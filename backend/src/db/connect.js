import dns from 'node:dns';
import mongoose from 'mongoose';
import { config } from '../config.js';

const opts = { serverSelectionTimeoutMS: 10_000, dbName: 'bughunter' };

export async function connectDb() {
  if (!config.mongoUri) throw new Error('MONGODB_URI is missing in backend/.env');
  try {
    await mongoose.connect(config.mongoUri, opts);
  } catch (err) {
    // mongodb+srv:// needs a DNS SRV lookup. Some Windows setups (local DNS proxy/VPN at 127.0.0.1)
    // refuse SRV queries -> "querySrv ECONNREFUSED". Retry with public DNS for this process only.
    if (!/querySrv|ENOTFOUND|ECONNREFUSED/.test(String(err.message)) || !config.mongoUri.startsWith('mongodb+srv://')) throw err;
    console.warn(`MongoDB SRV lookup failed (${err.code || err.message}); retrying with public DNS 8.8.8.8 / 1.1.1.1`);
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    await mongoose.connect(config.mongoUri, opts);
  }
  console.log('MongoDB connected');
}
