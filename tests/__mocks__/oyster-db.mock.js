module.exports = class OysterMock {
  constructor() {}
  call() { return Promise.resolve({}); }
};