module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/*.test.ts'],
  verbose: true,
  forceExit: true,
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
  collectCoverage: true,
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.test.ts', '!src/tests/**'],
  coverageDirectory: 'coverage',
  // No coverageThreshold gate yet: the four existing test files require a live Postgres
  // instance to run, so a real baseline couldn't be measured in this fix pass (see
  // AUDIT_REPORT.md ISSUE-024 and FIX_REPORT.md). Add a threshold once one is measured
  // against a real database — an unverified guess here risks breaking CI outright.
};
