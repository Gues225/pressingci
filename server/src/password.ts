import { z } from "zod";

// Single source of truth for password rules. 12 characters is the NIST
// SP 800-63B floor when no breached-password list is available; the upper
// bound keeps bcrypt inputs sane (bcrypt only considers the first 72 bytes).
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`)
  .max(PASSWORD_MAX_LENGTH);

// Login keeps min(1): an old, shorter password must still be able to log in
// once so the change-password flow can upgrade it.
export const loginPasswordSchema = z.string().min(1).max(PASSWORD_MAX_LENGTH);
