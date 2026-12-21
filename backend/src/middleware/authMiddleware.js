const jwt = require("jsonwebtoken");
const pool = require("../db");

exports.verifyToken = async (req, res, next) => {
  const header=req.headers.authorization;
  const token=typeof header==="string" && /^Bearer (\S+)$/.exec(header)?.[1];
  if(!token) return res.status(401).json({error:"No token provided"});
  let decoded;
  try{
    decoded=jwt.verify(token,process.env.JWT_SECRET,{algorithms:["HS256"]});
    if(!Number.isInteger(decoded.user_id)) throw Error("Invalid identity");
  }catch{
    return res.status(403).json({error:"Invalid or expired token"});
  }
  try{
    const {rows}=await pool.query("SELECT user_id,role,email FROM users WHERE user_id=$1",[decoded.user_id]);
    if(!rows[0] || rows[0].role!==decoded.role) return res.status(403).json({error:"Account changed. Sign in again."});
    req.user=rows[0];
    next();
  }catch{
    res.status(503).json({error:"Account verification unavailable"});
  }
};
