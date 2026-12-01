#!/usr/bin/env node
/* Create (or reset) a staff login. Prints a random one-time password once; it is never stored in plain text.
   Usage: node server/create-staff.js <email> [admin|support] [First] [Last] */
const crypto = require("crypto");
const { get, run } = require("./db");
const { hashPw } = require("./server");
const [email, role = "admin", first = "Admin", last = "User"] = process.argv.slice(2);
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { console.error("Usage: node server/create-staff.js <email> [admin|support] [First] [Last]"); process.exit(1); }
if (!["admin", "support"].includes(role)) { console.error("Role must be admin or support"); process.exit(1); }
const pw = crypto.randomBytes(9).toString("base64url") + "7a"; // letters + digits guaranteed
const e = email.trim().toLowerCase();
if (get("SELECT id FROM users WHERE email=?", e)) run("UPDATE users SET pw=?, role=?, disabled=0 WHERE email=?", hashPw(pw), role, e);
else run("INSERT INTO users(email,first,last,pw,role,created) VALUES(?,?,?,?,?,?)", e, first, last, hashPw(pw), role, new Date().toISOString());
console.log(`Staff login ready: ${e} (${role})\nOne-time password: ${pw}\nSign in at /admin/ and keep this password somewhere safe.`);
process.exit(0);
