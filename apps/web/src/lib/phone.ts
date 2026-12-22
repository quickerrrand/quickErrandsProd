/** Accepts Nigerian mobile numbers as typed (080…, +23480…, 23480…); the server normalises to E.164. */
export function isNigerianMobile(input: string): boolean {
  const digits = input.replace(/[\s()-]/g, "");
  return /^(\+?234|0)[789][01]\d{8}$/.test(digits);
}

/** Age in whole years on `today` for a YYYY-MM-DD birth date. */
export function ageOn(dateOfBirth: string, today = new Date()): number {
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  if (!year || !month || !day) return Number.NaN;
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age -= 1;
  return age;
}
