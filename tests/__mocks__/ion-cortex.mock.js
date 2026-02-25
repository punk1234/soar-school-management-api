module.exports = class CortexMock {
  constructor() {
    this.nodes = {};
  }

  sub()             {}
  unsub()           {}
  emit()            {}
  emitToOneOf()     {}
  emitToAllOf()     {}
  emitToOthersOf()  {}

  AsyncEmit()         { return Promise.resolve({}); }
  AsyncEmitToOneOf()  { return Promise.resolve({}); }
};