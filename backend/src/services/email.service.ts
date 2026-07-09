import nodemailer from "nodemailer";
import { config } from "../config";

const transporter = nodemailer.createTransport({
  host: config.smtp.host,
  port: config.smtp.port,
  secure: config.smtp.port === 465,
  auth: {
    user: config.smtp.user,
    pass: config.smtp.pass,
  },
});

export async function sendOtpEmail(to: string, otp: string, expiryMinutes: number): Promise<void> {
  await transporter.sendMail({
    from: `"EVS Election System" <${config.smtp.from}>`,
    to,
    subject: "Your EVS Verification Code",
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2>Email Verification</h2>
        <p>Your one-time verification code is:</p>
        <div style="font-size:2rem;font-weight:bold;letter-spacing:0.3rem;padding:16px;background:#f0f0f0;text-align:center;border-radius:8px">
          ${otp}
        </div>
        <p>This code expires in <strong>${expiryMinutes} minutes</strong>. Do not share it with anyone.</p>
        <p style="color:#888;font-size:0.85rem">If you did not request this, please ignore this email.</p>
      </div>
    `,
  });
}

export async function sendCredentialsEmail(
  to: string,
  voterId: string,
  tempPassword: string
): Promise<void> {
  await transporter.sendMail({
    from: `"EVS Election System" <${config.smtp.from}>`,
    to,
    subject: "Your EVS Voter Credentials — Action Required",
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2>Welcome to the EVS Voting Portal</h2>
        <p>Your voter registration has been verified. Use the credentials below to log in.</p>
        <p><strong>Voter ID:</strong> <code>${voterId}</code></p>
        <p><strong>Temporary Password:</strong> <code>${tempPassword}</code></p>
        <p style="color:#c0392b"><strong>⚠ You must change your password immediately after your first login.</strong>
        Your temporary password will be invalidated once you set a new one.</p>
        <p style="color:#888;font-size:0.85rem">This message will not be resent. Store your Voter ID safely.</p>
      </div>
    `,
  });
}

export async function sendVoteConfirmationEmail(
  to: string,
  electionTitle: string,
  txHash: string
): Promise<void> {
  await transporter.sendMail({
    from: `"EVS Election System" <${config.smtp.from}>`,
    to,
    subject: `Vote Confirmed — ${electionTitle}`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2>Your Vote Has Been Recorded</h2>
        <p>Your vote for <strong>${electionTitle}</strong> was successfully cast and recorded on the blockchain.</p>
        <p><strong>Transaction Hash:</strong></p>
        <code style="word-break:break-all">${txHash}</code>
        <p>You can independently verify this transaction on the block explorer within the EVS portal.
        This receipt does not reveal which candidate you voted for.</p>
        <p style="color:#888;font-size:0.85rem">Keep this transaction hash for your records.</p>
      </div>
    `,
  });
}

export async function sendAdminInviteEmail(
  to: string,
  inviteUrl: string,
  expiryHours: number
): Promise<void> {
  await transporter.sendMail({
    from: `"EVS Election System" <${config.smtp.from}>`,
    to,
    subject: "You've been invited to EVS as an Admin",
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2>Admin Invitation</h2>
        <p>You have been invited to join the EVS Election System as an administrator.</p>
        <p>Click the link below to complete your account setup. This link expires in <strong>${expiryHours} hours</strong>
        and can only be used once.</p>
        <a href="${inviteUrl}" style="display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none">
          Accept Invitation
        </a>
        <p style="color:#888;font-size:0.85rem">If you did not expect this invitation, ignore this email.</p>
      </div>
    `,
  });
}
