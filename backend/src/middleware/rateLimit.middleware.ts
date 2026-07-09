import rateLimit from "express-rate-limit";

export const registrationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  message: { error: "Too many registration attempts. Please try again in 1 minute." },
  standardHeaders: true,
  legacyHeaders: false,
});

export const otpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 1,
  message: { error: "OTP resend rate limit: 1 request per 60 seconds." },
  standardHeaders: true,
  legacyHeaders: false,
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: "Too many login attempts. Please try again in 15 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
});

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
});
