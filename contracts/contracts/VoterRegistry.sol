// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title VoterRegistry
 * @notice Registers voter identity commitments on-chain without storing raw PII.
 *         Only an anonymized hash of the voter's identity is stored.
 *         Supports Merkle-root batch anchoring for scalability.
 */
contract VoterRegistry is AccessControl {
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant SUPER_ADMIN_ROLE = keccak256("SUPER_ADMIN_ROLE");

    // identityHash => registered
    mapping(bytes32 => bool) private _registered;
    // identityHash => voterAddress (the ephemeral address used for voting)
    mapping(bytes32 => address) private _voterAddress;

    // Merkle roots anchored for batch verification
    bytes32[] public merkleRoots;
    uint256 public merkleRootTimestamp;

    event VoterRegistered(bytes32 indexed identityHash, address indexed voterAddress, uint256 timestamp);
    event MerkleRootAnchored(bytes32 indexed root, uint256 batchSize, uint256 timestamp);
    event VoterRevoked(bytes32 indexed identityHash, address indexed revokedBy, uint256 timestamp);

    error AlreadyRegistered(bytes32 identityHash);
    error NotRegistered(bytes32 identityHash);
    error ZeroAddress();

    constructor(address superAdmin) {
        _grantRole(DEFAULT_ADMIN_ROLE, superAdmin);
        _grantRole(SUPER_ADMIN_ROLE, superAdmin);
        _grantRole(ADMIN_ROLE, superAdmin);
    }

    /**
     * @notice Registers a voter identity commitment.
     * @param identityHash keccak256 of (govIdNumber + email + salt) — never raw PII.
     * @param voterAddress The ephemeral Ethereum address issued to this voter for signing votes.
     */
    function registerVoter(bytes32 identityHash, address voterAddress) external onlyRole(ADMIN_ROLE) {
        if (_registered[identityHash]) revert AlreadyRegistered(identityHash);
        if (voterAddress == address(0)) revert ZeroAddress();

        _registered[identityHash] = true;
        _voterAddress[identityHash] = voterAddress;

        emit VoterRegistered(identityHash, voterAddress, block.timestamp);
    }

    /**
     * @notice Revokes a voter registration (admin action for fraud cases).
     */
    function revokeVoter(bytes32 identityHash) external onlyRole(SUPER_ADMIN_ROLE) {
        if (!_registered[identityHash]) revert NotRegistered(identityHash);
        _registered[identityHash] = false;
        emit VoterRevoked(identityHash, msg.sender, block.timestamp);
    }

    /**
     * @notice Anchors a Merkle root of the current voter list for batch verification.
     * @param root The Merkle root computed off-chain over all registered identity hashes.
     * @param batchSize Number of entries in this batch.
     */
    function anchorMerkleRoot(bytes32 root, uint256 batchSize) external onlyRole(ADMIN_ROLE) {
        merkleRoots.push(root);
        merkleRootTimestamp = block.timestamp;
        emit MerkleRootAnchored(root, batchSize, block.timestamp);
    }

    /**
     * @notice Verifies a voter is included in the latest anchored Merkle batch.
     */
    function verifyMerkleProof(bytes32[] calldata proof, bytes32 leaf) external view returns (bool) {
        if (merkleRoots.length == 0) return false;
        bytes32 latestRoot = merkleRoots[merkleRoots.length - 1];
        return MerkleProof.verify(proof, latestRoot, leaf);
    }

    function isRegistered(bytes32 identityHash) external view returns (bool) {
        return _registered[identityHash];
    }

    function getVoterAddress(bytes32 identityHash) external view returns (address) {
        return _voterAddress[identityHash];
    }

    function getMerkleRootCount() external view returns (uint256) {
        return merkleRoots.length;
    }
}
