import { NextResponse } from 'next/server';

// Reports which integrations are configured. Never returns the secrets themselves.
export async function GET() {
  return NextResponse.json({
    razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET),
    razorpayMode: process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_') ? 'live' : process.env.RAZORPAY_KEY_ID ? 'test' : null,
    serviceRole: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  });
}
