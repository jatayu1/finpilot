/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest', // compiles TS with the real tsc → TypeORM decorator metadata works
  testEnvironment: 'node',
  testMatch: ['**/test/**/*.test.ts'],
  testTimeout: 20000, // DB + bcrypt can be a little slow
  maxWorkers: 1, // run the DB integration tests serially — they share the database
};
