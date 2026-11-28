// Rwandan mobile numbers in the one format payments expect: 07XXXXXXXX (10 digits).
// Accepts what people commonly type: spaces, dashes, dots, brackets, +250 / 250 / 00250 prefixes.
export function normalizeRwPhone(input?: string | null): string | null {
     if (!input) return null;
     let digits = input.replace(/[\s\-().]/g, "");
     if (digits.startsWith("+")) digits = digits.slice(1);
     if (digits.startsWith("00")) digits = digits.slice(2);
     if (!/^\d+$/.test(digits)) return null;
     if (digits.startsWith("250") && digits.length === 12) digits = `0${digits.slice(3)}`;
     else if (digits.length === 9 && digits.startsWith("7")) digits = `0${digits}`;
     return /^07\d{8}$/.test(digits) ? digits : null;
}

export const PHONE_HINT = "Use your Rwandan mobile number, for example 0788123456.";
