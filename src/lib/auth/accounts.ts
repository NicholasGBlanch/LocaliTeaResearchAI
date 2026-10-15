// Accounts and database sessions. The session cookie holds a random token;
// the database stores only its sha-256 hash, so a database leak does not
// expose usable session tokens.

import { createHash, randomBytes } from "node:crypto";
import { pool } from "@/lib/db";
import type { UserDTO } from "@/lib/dto";
import { SESSION_DAYS } from "./constants";
import { hashPassword, verifyPassword } from "./password";

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export class EmailTakenError extends Error {
  constructor() {
    super("An account with this email already exists.");
    this.name = "EmailTakenError";
  }
}

type UserRow = { userid: number; name: string | null; email: string; passwordhash: string | null };

const toUser = (row: UserRow): UserDTO => ({ id: row.userid, name: row.name, email: row.email });

export async function createUser(name: string, email: string, password: string) {
  const passwordHash = await hashPassword(password);
  try {
    const { rows } = await pool.query<UserRow>(
      "insert into users (name, email, passwordHash) values ($1, lower($2), $3) returning userId, name, email",
      [name, email, passwordHash],
    );
    return toUser(rows[0]);
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw new EmailTakenError();
    throw error;
  }
}

// Returns the user only when the email and password match.
export async function authenticate(email: string, password: string) {
  const { rows } = await pool.query<UserRow>(
    "select userId, name, email, passwordHash from users where lower(email) = lower($1)",
    [email],
  );
  const valid = await verifyPassword(password, rows[0]?.passwordhash ?? null);
  return valid && rows[0] ? toUser(rows[0]) : null;
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await pool.query("insert into sessions (sessionId, userId, expiresAt) values ($1, $2, $3)", [tokenHash(token), userId, expiresAt]);
  // Opportunistic clean-up of expired sessions.
  await pool.query("delete from sessions where expiresAt < now()");
  return { token, expiresAt };
}

export async function userForSession(token: string | undefined) {
  if (!token || token.length > 200) return null;
  const { rows } = await pool.query<UserRow>(
    `select u.userId, u.name, u.email, null as passwordHash
       from sessions s join users u using (userId)
      where s.sessionId = $1 and s.expiresAt > now()`,
    [tokenHash(token)],
  );
  return rows[0] ? toUser(rows[0]) : null;
}

export async function deleteSession(token: string | undefined) {
  if (token) await pool.query("delete from sessions where sessionId = $1", [tokenHash(token)]);
}
