import jwt from "jsonwebtoken";
import User from "../models/user.model.js";

export const protectRoute = async (req, res, next) => {
  try {
    const token = req.cookies.jwt;

    if (!token) {
      return res.status(401).json({ message: "Unauthorized - No Token Provided" });
    }

    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is not configured");
      return res.status(500).json({ message: "Internal server error" });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (jwtError) {
      if (jwtError.name === "TokenExpiredError") {
        return res.status(401).json({ message: "Unauthorized - Token Expired" });
      }
      return res.status(401).json({ message: "Unauthorized - Invalid Token" });
    }

    const user = await User.findById(decoded.userId).select("-password +tokenVersion");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const jwtVersion = typeof decoded.tokenVersion === "number" ? decoded.tokenVersion : 0;
    const dbVersion = typeof user.tokenVersion === "number" ? user.tokenVersion : 0;
    if (jwtVersion !== dbVersion) {
      return res.status(401).json({ message: "Unauthorized - Token Revoked" });
    }

    const userObj = user.toObject();
    delete userObj.tokenVersion;
    req.user = userObj;

    next();
  } catch (error) {
    console.log("Error in protectRoute middleware: ", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
};
