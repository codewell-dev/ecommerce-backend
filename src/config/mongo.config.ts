import { registerAs } from '@nestjs/config';

export default registerAs('mongo', () => ({
  uri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/saas_commerce',
  dbName: process.env.MONGODB_DB_NAME ?? 'saas_commerce',
}));
