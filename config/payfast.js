import dotenv from 'dotenv';
dotenv.config();

const PAYFAST_CONFIG = {
  merchantId: process.env.PAYFAST_MERCHANT_ID,
  passphrase: process.env.PAYFAST_PASS_PHRASE,
  sandbox: process.env.PAYFAST_SANDBOX === 'true',
  baseUrl: process.env.PAYFAST_SANDBOX === 'true' 
    ? 'https://sandbox.payfast.co.za' 
    : 'https://www.payfast.co.za',
};

const COMMISSION_RATE = parseFloat(process.env.COMMISSION_RATE) || 0.10;

export { PAYFAST_CONFIG, COMMISSION_RATE };