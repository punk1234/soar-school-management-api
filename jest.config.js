/** @type {import('ts-jest/dist/types').InitialOptionsTsJest} */

// Bootstrap Test credentials
process.env.ENV="test"
process.env.SERVICE_NAME="axion_test"
process.env.LONG_TOKEN_SECRET="long_token_secret"
process.env.SHORT_TOKEN_SECRET="short_token_secret"
process.env.NACL_SECRET="nacl_secret"

SUPERADMIN_EMAIL="integration-test@example.com"
SUPERADMIN_PASSWORD="p@ssword"

module.exports = {
  testEnvironment: "node",
  setupFilesAfterEnv: ["./jest.setup.js"],
  testMatch: ['**/tests/*.spec.js']
};
