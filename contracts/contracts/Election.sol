// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title Election
 * @notice Manages election lifecycle, candidates, commit-reveal voting, and tallying.
 *
 * Voting scheme: commit-reveal
 *   Phase 1 (OPEN):   castVote(electionId, commitment)
 *                     commitment = keccak256(abi.encode(candidateId, salt, identityHash))
 *   Phase 2 (CLOSED): revealVote(electionId, candidateId, salt, identityHash)
 *                     Contract verifies commitment, increments tally.
 *   Phase 3 (TALLIED/PUBLISHED): results publicly readable.
 *
 * This prevents real-time vote surveillance while keeping totals independently verifiable.
 */
contract Election is AccessControl {
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant SUPER_ADMIN_ROLE = keccak256("SUPER_ADMIN_ROLE");

    enum ElectionState { DRAFT, OPEN, CLOSED, TALLIED, PUBLISHED }

    struct Candidate {
        uint256 id;
        string name;
        string party;
        string constituency;
        bool active;
    }

    struct ElectionRecord {
        uint256 id;
        string title;
        string description;
        uint256 startTime;
        uint256 endTime;
        ElectionState state;
        uint256 totalVotes;
        uint256 candidateCount;
    }

    uint256 private _electionIdCounter;
    uint256 private _candidateIdCounter;

    // electionId => ElectionRecord
    mapping(uint256 => ElectionRecord) public elections;
    // electionId => candidateId => Candidate
    mapping(uint256 => mapping(uint256 => Candidate)) public candidates;
    // electionId => identityHash => commitment (phase 1)
    mapping(uint256 => mapping(bytes32 => bytes32)) private _commitments;
    // electionId => identityHash => revealed
    mapping(uint256 => mapping(bytes32 => bool)) private _revealed;
    // electionId => identityHash => hasVoted (commit registered)
    mapping(uint256 => mapping(bytes32 => bool)) private _hasVoted;
    // electionId => candidateId => voteCount (populated during reveal)
    mapping(uint256 => mapping(uint256 => uint256)) public voteTally;

    event ElectionCreated(uint256 indexed electionId, string title, uint256 startTime, uint256 endTime);
    event ElectionStateChanged(uint256 indexed electionId, ElectionState newState, address indexed changedBy);
    event CandidateAdded(uint256 indexed electionId, uint256 candidateId, string name);
    event VoteCommitted(uint256 indexed electionId, bytes32 indexed identityHash, bytes32 commitment);
    event VoteRevealed(uint256 indexed electionId, bytes32 indexed identityHash, uint256 candidateId);
    event TallyFinalized(uint256 indexed electionId, uint256 totalVotes);

    error ElectionNotFound(uint256 electionId);
    error InvalidStateTransition(ElectionState current, ElectionState desired);
    error VotingNotOpen(uint256 electionId);
    error RevealNotOpen(uint256 electionId);
    error AlreadyVoted(bytes32 identityHash);
    error AlreadyRevealed(bytes32 identityHash);
    error InvalidCommitment();
    error InvalidCandidate(uint256 candidateId);
    error VotingWindowNotExpired();
    error ZeroAddress();

    constructor(address superAdmin) {
        if (superAdmin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, superAdmin);
        _grantRole(SUPER_ADMIN_ROLE, superAdmin);
        _grantRole(ADMIN_ROLE, superAdmin);
    }

    // ─── Election management ───────────────────────────────────────────────

    function createElection(
        string calldata title,
        string calldata description,
        uint256 startTime,
        uint256 endTime
    ) external onlyRole(ADMIN_ROLE) returns (uint256 electionId) {
        require(endTime > startTime, "endTime must be after startTime");
        require(startTime > block.timestamp, "startTime must be in the future");

        _electionIdCounter++;
        electionId = _electionIdCounter;

        elections[electionId] = ElectionRecord({
            id: electionId,
            title: title,
            description: description,
            startTime: startTime,
            endTime: endTime,
            state: ElectionState.DRAFT,
            totalVotes: 0,
            candidateCount: 0
        });

        emit ElectionCreated(electionId, title, startTime, endTime);
        emit ElectionStateChanged(electionId, ElectionState.DRAFT, msg.sender);
    }

    function openElection(uint256 electionId) external onlyRole(ADMIN_ROLE) {
        ElectionRecord storage e = _getElection(electionId);
        if (e.state != ElectionState.DRAFT) revert InvalidStateTransition(e.state, ElectionState.OPEN);
        e.state = ElectionState.OPEN;
        emit ElectionStateChanged(electionId, ElectionState.OPEN, msg.sender);
    }

    function closeElection(uint256 electionId) external onlyRole(ADMIN_ROLE) {
        ElectionRecord storage e = _getElection(electionId);
        if (e.state != ElectionState.OPEN) revert InvalidStateTransition(e.state, ElectionState.CLOSED);
        e.state = ElectionState.CLOSED;
        emit ElectionStateChanged(electionId, ElectionState.CLOSED, msg.sender);
    }

    function finalizeElection(uint256 electionId) external onlyRole(ADMIN_ROLE) {
        ElectionRecord storage e = _getElection(electionId);
        if (e.state != ElectionState.CLOSED) revert InvalidStateTransition(e.state, ElectionState.TALLIED);
        e.state = ElectionState.TALLIED;
        emit TallyFinalized(electionId, e.totalVotes);
        emit ElectionStateChanged(electionId, ElectionState.TALLIED, msg.sender);
    }

    function publishElection(uint256 electionId) external onlyRole(ADMIN_ROLE) {
        ElectionRecord storage e = _getElection(electionId);
        if (e.state != ElectionState.TALLIED) revert InvalidStateTransition(e.state, ElectionState.PUBLISHED);
        e.state = ElectionState.PUBLISHED;
        emit ElectionStateChanged(electionId, ElectionState.PUBLISHED, msg.sender);
    }

    // ─── Candidate management ──────────────────────────────────────────────

    /**
     * @notice Only admins may add candidates. On-chain enforcement in addition to backend RBAC.
     */
    function addCandidate(
        uint256 electionId,
        string calldata name,
        string calldata party,
        string calldata constituency
    ) external onlyRole(ADMIN_ROLE) returns (uint256 candidateId) {
        ElectionRecord storage e = _getElection(electionId);
        require(e.state == ElectionState.DRAFT, "Candidates can only be added in DRAFT state");

        _candidateIdCounter++;
        candidateId = _candidateIdCounter;

        candidates[electionId][candidateId] = Candidate({
            id: candidateId,
            name: name,
            party: party,
            constituency: constituency,
            active: true
        });
        e.candidateCount++;

        emit CandidateAdded(electionId, candidateId, name);
    }

    // ─── Voting: commit phase ──────────────────────────────────────────────

    /**
     * @notice Voter commits a blinded vote. Called by the backend on voter's behalf.
     * @param electionId The election.
     * @param identityHash The voter's anonymized identity commitment.
     * @param commitment keccak256(abi.encode(candidateId, salt, identityHash))
     */
    function castVote(
        uint256 electionId,
        bytes32 identityHash,
        bytes32 commitment
    ) external onlyRole(ADMIN_ROLE) {
        ElectionRecord storage e = _getElection(electionId);

        if (e.state != ElectionState.OPEN) revert VotingNotOpen(electionId);
        if (block.timestamp < e.startTime || block.timestamp > e.endTime) revert VotingNotOpen(electionId);
        if (_hasVoted[electionId][identityHash]) revert AlreadyVoted(identityHash);

        _commitments[electionId][identityHash] = commitment;
        _hasVoted[electionId][identityHash] = true;
        e.totalVotes++;

        emit VoteCommitted(electionId, identityHash, commitment);
    }

    // ─── Voting: reveal phase ──────────────────────────────────────────────

    /**
     * @notice Reveals a previously committed vote after the election closes.
     * @param electionId The election.
     * @param identityHash The voter's anonymized identity.
     * @param candidateId The candidate the voter chose.
     * @param salt The random salt used during commitment.
     */
    function revealVote(
        uint256 electionId,
        bytes32 identityHash,
        uint256 candidateId,
        bytes32 salt
    ) external onlyRole(ADMIN_ROLE) {
        ElectionRecord storage e = _getElection(electionId);

        if (e.state != ElectionState.CLOSED) revert RevealNotOpen(electionId);
        if (!_hasVoted[electionId][identityHash]) revert InvalidCommitment();
        if (_revealed[electionId][identityHash]) revert AlreadyRevealed(identityHash);
        if (!candidates[electionId][candidateId].active) revert InvalidCandidate(candidateId);

        bytes32 expectedCommitment = keccak256(abi.encode(candidateId, salt, identityHash));
        if (_commitments[electionId][identityHash] != expectedCommitment) revert InvalidCommitment();

        _revealed[electionId][identityHash] = true;
        voteTally[electionId][candidateId]++;

        emit VoteRevealed(electionId, identityHash, candidateId);
    }

    // ─── View functions ────────────────────────────────────────────────────

    function getElectionState(uint256 electionId) external view returns (ElectionState) {
        return _getElection(electionId).state;
    }

    function hasVoted(uint256 electionId, bytes32 identityHash) external view returns (bool) {
        return _hasVoted[electionId][identityHash];
    }

    function hasRevealed(uint256 electionId, bytes32 identityHash) external view returns (bool) {
        return _revealed[electionId][identityHash];
    }

    function getVoteTally(uint256 electionId, uint256 candidateId) external view returns (uint256) {
        return voteTally[electionId][candidateId];
    }

    function getCandidate(uint256 electionId, uint256 candidateId) external view returns (Candidate memory) {
        return candidates[electionId][candidateId];
    }

    function electionCount() external view returns (uint256) {
        return _electionIdCounter;
    }

    // ─── Internal ─────────────────────────────────────────────────────────

    function _getElection(uint256 electionId) internal view returns (ElectionRecord storage) {
        require(elections[electionId].id != 0, "Election not found");
        return elections[electionId];
    }
}
