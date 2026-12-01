import { generateToken } from "../lib/utils.js";
import User from "../models/user.model.js";
import bcrypt from "bcryptjs";
import cloudinary from "../lib/cloudinary.js";
import { validateBase64Image } from "../lib/imageValidation.js";
import {
  RESET_COOLDOWN_MS,
  RESET_TOKEN_TTL_MS,
  buildResetPasswordUrl,
  createResetTokenPair,
  hashResetToken,
} from "../lib/resetPassword.js";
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
  "If an account exists for that email, a reset link has been sent.";
const EMAIL_REGEX = /^\S+@\S+\.\S+$/;
const HEX_TOKEN_REGEX = /^[0-9a-fA-F]{64}$/;

/**
 * Factory for forgotPassword so Stage 2 / tests can inject an isolated email dispatcher.
 */
export const createForgotPasswordHandler =
  (sendResetEmail = null) =>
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

      const { rawToken, tokenHash } = createResetTokenPair();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);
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
            resetPasswordTokenHash: tokenHash,
            resetPasswordExpiresAt: expiresAt,
            resetPasswordRequestedAt: now,
          },
        },
        { new: true }
      );

      if (updatedUser) {
        try {
          const resetUrl = buildResetPasswordUrl(rawToken);
          // Stage 2 will attach Resend email delivery here without logging rawToken or resetUrl
          if (typeof sendResetEmail === "function") {
            await sendResetEmail({
              to: updatedUser.email,
              resetUrl,
              tokenHash,
            });
          }
        } catch (deliveryError) {
          console.error("Failed to process password reset request:", deliveryError.message);
          await User.updateOne(
            { _id: updatedUser._id, resetPasswordTokenHash: tokenHash },
            {
              $unset: {
                resetPasswordTokenHash: 1,
                resetPasswordExpiresAt: 1,
                resetPasswordRequestedAt: 1,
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

export const resetPassword = async (req, res) => {
  const { token, newPassword } = req.body;
  try {
    if (typeof token !== "string" || !HEX_TOKEN_REGEX.test(token)) {
      return res.status(400).json({ message: "Invalid or expired reset token" });
    }

    if (typeof newPassword !== "string" || newPassword.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const tokenHash = hashResetToken(token.toLowerCase());
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const updatedUser = await User.findOneAndUpdate(
      {
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: { $gt: new Date() },
      },
      {
        $set: { password: hashedPassword },
        $inc: { tokenVersion: 1 },
        $unset: {
          resetPasswordTokenHash: 1,
          resetPasswordExpiresAt: 1,
          resetPasswordRequestedAt: 1,
        },
      },
      { new: true }
    );

    if (!updatedUser) {
      return res.status(400).json({ message: "Invalid or expired reset token" });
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
