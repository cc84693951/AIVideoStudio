import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const header = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url");
const audience = "studio-gateway";
const claimsSchema = z.object({ sub: z.string().min(1), device: z.string().min(6), exp: z.number().int(), aud: z.literal(audience) });

const signature = (input: string, secret: string) => createHmac("sha256", secret).update(input).digest();

export function issueActivationToken(accountId: string, device: string, secret: string) {
  const raw = JSON.stringify({ sub: accountId, device, aud: audience, exp: Math.floor(Date.now() / 1000) + 8 * 3600 });
  const input = header + "." + Buffer.from(raw).toString("base64url");
  return input + "." + signature(input, secret).toString("base64url");
}

export function verifyActivationToken(value: string, secret: string) {
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== header || !/^[A-Za-z0-9_-]{43}$/.test(parts[2])) throw new Error("令牌格式无效");
  const expected = signature(parts[0] + "." + parts[1], secret);
  const actual = Buffer.from(parts[2], "base64url");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new Error("令牌签名无效");
  const claims = claimsSchema.parse(JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")));
  if (claims.exp <= Math.floor(Date.now() / 1000)) throw new Error("激活令牌已过期");
  return claims;
}
