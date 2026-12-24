/**
 * The Jest environment of jest-expo, plus `nodeFetch`: the real `fetch` of
 * Node.js. jest-expo replaces the global `fetch` with the fetch of Expo,
 * which needs the native module. The tests of the feedback request use
 * `nodeFetch` to talk to a real local server, with no mock of the network.
 */
// The environment that the preset of jest-expo names, read from the preset
// itself, so that a new version can move the file.
const ExpoEnvironment = require(require('jest-expo/jest-preset').testEnvironment);

class NodeFetchEnvironment extends ExpoEnvironment {
  constructor(...args) {
    super(...args);
    this.global.nodeFetch = fetch;
  }
}

module.exports = NodeFetchEnvironment;
module.exports.TestEnvironment = NodeFetchEnvironment;
