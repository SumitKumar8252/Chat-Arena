import { generateToken } from "../lib/utils.js";
import User from "../models/user.model.js";
import bcrypt from "bcryptjs";
import cloudinary from "../lib/cloudinary.js";
import { validateBase64Image } from "../lib/imageValidation.js";
import {
  MAX_RESET_OTP_ATTEMPTS,
  RESET_COOLDOWN_MS,
  RESET_OTP_TTL_MS,
  createResetOtpPair,
  hashResetOtp,
} from "../lib/resetPassword.js";
import { sendPasswordResetOtpEmail } from "../lib/email.js";
import { io } from "../lib/socket.js";


// sign up controller
export const signup = async (req, res) => {
  const { fullName, email, password } = req.body;
  try {
    if (!fullName || !email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (typeof fullName !== "string" || typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ message: "Invalid input types" });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (user) return res.status(400).json({ message: "Email already exists" });

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newUser = new User({
      fullName: fullName.trim(),
      email: normalizedEmail,
      password: hashedPassword,
    });

    await newUser.save();
    generateToken(newUser._id, res, newUser.tokenVersion ?? 0);

    res.status(201).json({
      _id: newUser._id,
      fullName: newUser.fullName,
      email: newUser.email,
      profilePic: newUser.profilePic,
      createdAt: newUser.createdAt,
    });
  } catch (error) {
    console.log("Error in signup controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};


// login controller
export const login = async (req, res) => {
  const { email, password } = req.body;
  try {
    if (!email || !password || typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail }).select("+tokenVersion");

    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const isPasswordCorrect = await bcrypt.compare(password, user.password);
    if (!isPasswordCorrect) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    generateToken(user._id, res, user.tokenVersion ?? 0);

    res.status(200).json({
      _id: user._id,
      fullName: user.fullName,
      email: user.email,
      profilePic: user.profilePic,
      createdAt: user.createdAt,
    });
  } catch (error) {
    console.log("Error in login controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};


// logout controller
export const logout = (req, res) => {
  try {
    res.cookie("jwt", "", {
      maxAge: 0,
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV !== "development",
    });
    res.status(200).json({ message: "Logged out successfully" });
  } catch (error) {
    console.log("Error in logout controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};


// update profile controller
export const updateProfile = async (req, res) => {
  try {
    const { profilePic } = req.body;
    const userId = req.user._id;

    if (!profilePic) {
      return res.status(400).json({ message: "Profile pic is required" });
    }

    const validation = validateBase64Image(profilePic);
    if (!validation.valid) {
      return res.status(400).json({ message: validation.message });
    }

    const uploadResponse = await cloudinary.uploader.upload(profilePic);
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { profilePic: uploadResponse.secure_url },
      { new: true }
    ).select("-password");

    res.status(200).json(updatedUser);
  } catch (error) {
    console.log("error in update profile:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};


// check auth controller
export const checkAuth = (req, res) => {
  try {
    res.status(200).json(req.user);
  } catch (error) {
    console.log("Error in checkAuth controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const FORGOT_PASSWORD_GENERIC_MESSAGE =
  "If an account exists for that email, a verification OTP has been sent.";
const EMAIL_REGEX = /^\S+@\S+\.\S+$/;
const OTP_REGEX = /^\d{6}$/;

const recordFailedOtpAttempt = async (normalizedEmail) => {
  const failedUser = await User.findOneAndUpdate(
    {
      email: normalizedEmail,
      resetPasswordTokenHash: { $exists: true },
      resetPasswordExpiresAt: { $gt: new Date() },
    },
    { $inc: { resetPasswordOtpAttempts: 1 } },
    { new: true }
  ).select("+resetPasswordOtpAttempts");

  if (failedUser && failedUser.resetPasswordOtpAttempts >= MAX_RESET_OTP_ATTEMPTS) {
    await User.updateOne(
      { _id: failedUser._id, resetPasswordOtpAttempts: { $gte: MAX_RESET_OTP_ATTEMPTS } },
      {
        $unset: {
          resetPasswordTokenHash: 1,
          resetPasswordExpiresAt: 1,
          resetPasswordRequestedAt: 1,
          resetPasswordOtpAttempts: 1,
        },
      }
    );
  }
};

/**
 * Factory for forgotPassword so tests can inject a mock email sender without calling Resend.
 */
export const createForgotPasswordHandler =
  (sendOtpEmail = sendPasswordResetOtpEmail) =>
  async (req, res) => {
    const { email } = req.body;
    try {
      if (!email || typeof email !== "string") {
        return res.status(400).json({ message: "Valid email is required" });
      }

      const normalizedEmail = email.trim().toLowerCase();
      if (!EMAIL_REGEX.test(normalizedEmail)) {
        return res.status(400).json({ message: "Valid email is required" });
      }

      const { otp, otpHash } = createResetOtpPair(normalizedEmail);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + RESET_OTP_TTL_MS);
      const cooldownCutoff = new Date(now.getTime() - RESET_COOLDOWN_MS);

      const updatedUser = await User.findOneAndUpdate(
        {
          email: normalizedEmail,
          $or: [
            { resetPasswordRequestedAt: { $exists: false } },
            { resetPasswordRequestedAt: null },
            { resetPasswordRequestedAt: { $lte: cooldownCutoff } },
          ],
        },
        {
          $set: {
            resetPasswordTokenHash: otpHash,
            resetPasswordExpiresAt: expiresAt,
            resetPasswordRequestedAt: now,
            resetPasswordOtpAttempts: 0,
          },
        },
        { new: true }
      );

      if (updatedUser) {
        try {
          await sendOtpEmail({
            to: updatedUser.email,
            otp,
            idempotencyKey: `reset-otp-${otpHash}`,
          });
        } catch (deliveryError) {
          console.error("Failed to deliver password reset OTP:", deliveryError.message);
          await User.updateOne(
            { _id: updatedUser._id, resetPasswordTokenHash: otpHash },
            {
              $unset: {
                resetPasswordTokenHash: 1,
                resetPasswordExpiresAt: 1,
                resetPasswordRequestedAt: 1,
                resetPasswordOtpAttempts: 1,
              },
            }
          );
        }
      }

      return res.status(200).json({ message: FORGOT_PASSWORD_GENERIC_MESSAGE });
    } catch (error) {
      console.error("Error in forgotPassword controller:", error.message);
      return res.status(200).json({ message: FORGOT_PASSWORD_GENERIC_MESSAGE });
    }
  };

export const forgotPassword = createForgotPasswordHandler();

export const verifyResetOtp = async (req, res) => {
  const { email, otp } = req.body;
  try {
    if (!email || typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ message: "Valid email is required" });
    }

    if (typeof otp !== "string" || !OTP_REGEX.test(otp.trim())) {
      return res.status(400).json({ message: "Invalid or expired OTP" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const otpHash = hashResetOtp(normalizedEmail, otp.trim());

    const matchingUser = await User.findOne({
      email: normalizedEmail,
      resetPasswordTokenHash: otpHash,
      resetPasswordExpiresAt: { $gt: new Date() },
      resetPasswordOtpAttempts: { $lt: MAX_RESET_OTP_ATTEMPTS },
    });

    if (!matchingUser) {
      await recordFailedOtpAttempt(normalizedEmail);
      return res.status(400).json({ message: "Invalid or expired OTP" });
    }

    return res.status(200).json({ message: "OTP verified successfully" });
  } catch (error) {
    console.error("Error in verifyResetOtp controller:", error.message);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

export const resetPassword = async (req, res) => {
  const { email, otp, newPassword } = req.body;
  try {
    if (!email || typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ message: "Valid email is required" });
    }

    if (typeof otp !== "string" || !OTP_REGEX.test(otp.trim())) {
      return res.status(400).json({ message: "Invalid or expired OTP" });
    }

    if (typeof newPassword !== "string" || newPassword.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const otpHash = hashResetOtp(normalizedEmail, otp.trim());
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const updatedUser = await User.findOneAndUpdate(
      {
        email: normalizedEmail,
        resetPasswordTokenHash: otpHash,
        resetPasswordExpiresAt: { $gt: new Date() },
        resetPasswordOtpAttempts: { $lt: MAX_RESET_OTP_ATTEMPTS },
      },
      {
        $set: { password: hashedPassword },
        $inc: { tokenVersion: 1 },
        $unset: {
          resetPasswordTokenHash: 1,
          resetPasswordExpiresAt: 1,
          resetPasswordRequestedAt: 1,
          resetPasswordOtpAttempts: 1,
        },
      },
      { new: true }
    );

    if (!updatedUser) {
      await recordFailedOtpAttempt(normalizedEmail);
      return res.status(400).json({ message: "Invalid or expired OTP" });
    }

    try {
      io.in(updatedUser._id.toString()).disconnectSockets(true);
    } catch (socketError) {
      console.error("Error disconnecting user sockets after reset:", socketError.message);
    }

    return res.status(200).json({ message: "Password has been reset successfully" });
  } catch (error) {
    console.error("Error in resetPassword controller:", error.message);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};
