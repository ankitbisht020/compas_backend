import type { Logger } from 'pino';

export type OtpChannel = 'sms' | 'whatsapp';

export interface SmsProvider {
  sendOtp(phone: string, code: string, channel: OtpChannel): Promise<void>;
}

/** Development provider: writes the code to the server log instead of sending it. */
export function consoleSms(log: Logger): SmsProvider {
  return {
    async sendOtp(phone, code, channel) {
      log.info({ phone, channel }, `OTP for +91 ${phone}: ${code}`);
    },
  };
}
