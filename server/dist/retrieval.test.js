"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const retrieval_1 = require("./retrieval");
for (const m of retrieval_1.methods) {
    (0, node_test_1.test)(`${m}: empty, punctuation and unrelated queries return nothing`, () => {
        for (const q of ['', '   ', '?!', 'the of a', 'zzzz qqqq'])
            node_assert_1.default.deepStrictEqual((0, retrieval_1.search)(q, m), []);
    });
    (0, node_test_1.test)(`${m}: finds an exact match, ignoring case`, () => {
        node_assert_1.default.strictEqual((0, retrieval_1.search)('OOMKILLED memory limit', m)[0].id, 'oom');
    });
    (0, node_test_1.test)(`${m}: respects k`, () => node_assert_1.default.ok((0, retrieval_1.search)('server logs token', m, 1).length <= 1));
}
(0, node_test_1.test)('trigram tolerates typos', () => node_assert_1.default.strictEqual((0, retrieval_1.search)('postgress conection', 'trigram')[0].id, 'db-pool'));
(0, node_test_1.test)('hybrid recall@3 does not regress', () => {
    node_assert_1.default.ok((0, retrieval_1.evaluate)().find(r => r.method === 'hybrid').recall3 >= 0.8);
});
