/**
 * The reminder job's edges: the window it looks in, the text a patient reads,
 * and the two facts that decide whether a webhook can be trusted at all.
 */
import { createHmac } from 'crypto';
import { describe, expect, it } from 'vitest';
import { reminderBody, reminderParams, reminderWindow, REMINDER_LEAD_HOURS } from '../whatsapp/reminders';
import { phoneKey, validSignature } from '../whatsapp/inbound';

const at = (iso: string) => new Date(iso);

describe('reminder window', () => {
  it('looks a day ahead, with room for a late run', () => {
    const now = at('2026-12-08T09:00:00Z');
    const { from, to } = reminderWindow(now);
    expect(from.toISOString()).toBe('2026-12-09T07:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-09T11:00:00.000Z');
  });

  it('is centred on the lead time', () => {
    const now = at('2026-12-08T00:00:00Z');
    const { from, to } = reminderWindow(now, REMINDER_LEAD_HOURS, 0);
    expect(from.getTime()).toBe(now.getTime() + REMINDER_LEAD_HOURS * 3_600_000);
    expect(to.getTime()).toBe(from.getTime());
  });
});

describe('the reminder text', () => {
  const candidate = {
    appointmentId: 'a1', clinicId: 'c1', clinicName: 'عيادة الاختبار', timezone: 'Africa/Cairo',
    patientName: 'محمد', phone: '01000000007', doctorName: 'سارة',
    startsAt: at('2026-12-09T10:30:00Z'),
  };

  it('prints the clinic day and time, not UTC', () => {
    const body = reminderBody(candidate);
    // a patient reads this with nobody to ask: the day, month and year are
    // spelled out, and the digits are the clinic's Western ones
    expect(body).toContain('ديسمبر');
    expect(body).toContain('2026');
    expect(body).toContain('12:30');
    expect(body).toContain('عيادة الاختبار');
    expect(body).not.toMatch(/\d\/\d/);
  });

  it('sends the same facts as template parameters', () => {
    const params = reminderParams(candidate);
    expect(params.slice(0, 3)).toEqual(['محمد', 'عيادة الاختبار', 'د. سارة']);
    expect(params[3]).toContain('ديسمبر');
    expect(params[3]).toContain('2026');
    expect(params[4]).toBe('12:30');
  });
});

describe('inbound routing helpers', () => {
  it('treats the local and international forms of a number as one patient', () => {
    expect(phoneKey('01000000007')).toBe(phoneKey('+201000000007'));
    expect(phoneKey('01000000007')).toBe(phoneKey('00201000000007'));
  });

  it('does not confuse two different numbers', () => {
    expect(phoneKey('01000000007')).not.toBe(phoneKey('01000000008'));
  });

  it('accepts a signature Meta would have produced and rejects anything else', () => {
    const secret = 'app-secret';
    const body = '{"entry":[]}';
    const good = 'sha256=' + createHmac('sha256', secret).update(body, 'utf8').digest('hex');
    expect(validSignature(body, good, secret)).toBe(true);
    expect(validSignature(body, good, 'other-secret')).toBe(false);
    expect(validSignature(body + ' ', good, secret)).toBe(false);
    expect(validSignature(body, null, secret)).toBe(false);
    expect(validSignature(body, good, undefined)).toBe(false);
  });
});
