/** Minimal dependency-free validation. */

export const required = (v: unknown): boolean =>
  typeof v === 'string' ? v.trim().length > 0 : v != null;

export const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export const isPhone = (v: string): boolean => /^0\d{9,10}$/.test(v.trim()) || /^\+?\d{8,15}$/.test(v.trim());

export function passwordIssue(pw: string): string | null {
  if (pw.length < 8) return 'كلمة المرور ٨ أحرف على الأقل';
  if (!/[a-zA-Z]/.test(pw) && !/[\u0600-\u06FF]/.test(pw)) return 'أضف حرفاً واحداً على الأقل';
  if (!/\d/.test(pw)) return 'أضف رقماً واحداً على الأقل';
  return null;
}
