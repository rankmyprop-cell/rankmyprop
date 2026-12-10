"use strict";

const fs = require("node:fs");
const path = require("node:path");

const STORE_PATH = path.resolve(process.cwd(), ".rmp-local-rbac.json");

function loadStore() {
  try {
    if (!fs.existsSync(STORE_PATH)) return {};
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveStore(data) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), "utf8");
}

function makeDocSnap(id, data) {
  const exists = data !== undefined && data !== null;
  return {
    id,
    exists,
    data: () => (exists ? structuredClone(data) : undefined)
  };
}

function makeQuerySnap(entries) {
  const docs = entries.map(([id, data]) => makeDocSnap(id, data));
  return {
    empty: docs.length === 0,
    size: docs.length,
    docs,
    forEach(cb) {
      docs.forEach(cb);
    }
  };
}

function makeQuery(collectionName, filters = [], order = null, maxLimit = null) {
  const getEntries = () => {
    const store = loadStore();
    const col = store[collectionName] && typeof store[collectionName] === "object" ? store[collectionName] : {};
    let entries = Object.entries(col);

    for (const f of filters) {
      entries = entries.filter(([, doc]) => {
        const val = doc ? doc[f.field] : undefined;
        if (f.op === "==") return val === f.value;
        return false;
      });
    }

    if (order) {
      entries.sort(([, a], [, b]) => {
        const av = a ? a[order.field] : undefined;
        const bv = b ? b[order.field] : undefined;
        if (av === bv) return 0;
        if (av === undefined || av === null) return 1;
        if (bv === undefined || bv === null) return -1;
        const cmp = av < bv ? -1 : 1;
        return order.dir === "desc" ? -cmp : cmp;
      });
    }

    if (typeof maxLimit === "number" && maxLimit >= 0) {
      entries = entries.slice(0, maxLimit);
    }

    return entries;
  };

  return {
    where(field, op, value) {
      return makeQuery(collectionName, [...filters, { field, op, value }], order, maxLimit);
    },
    orderBy(field, dir = "asc") {
      return makeQuery(collectionName, filters, { field, dir: String(dir).toLowerCase() }, maxLimit);
    },
    limit(n) {
      return makeQuery(collectionName, filters, order, Number(n));
    },
    count() {
      return {
        async get() {
          const entries = getEntries();
          return { data: () => ({ count: entries.length }) };
        }
      };
    },
    async get() {
      return makeQuerySnap(getEntries());
    }
  };
}

function makeDocRef(collectionName, docId) {
  return {
    __col: collectionName,
    __id: String(docId),
    id: String(docId),
    async get() {
      const store = loadStore();
      const col = store[collectionName] || {};
      return makeDocSnap(String(docId), col[String(docId)]);
    },
    async set(data, opts = {}) {
      const store = loadStore();
      if (!store[collectionName]) store[collectionName] = {};
      if (opts?.merge && store[collectionName][String(docId)]) {
        store[collectionName][String(docId)] = {
          ...store[collectionName][String(docId)],
          ...structuredClone(data)
        };
      } else {
        store[collectionName][String(docId)] = structuredClone(data);
      }
      saveStore(store);
    },
    async update(patch) {
      const store = loadStore();
      if (!store[collectionName] || !store[collectionName][String(docId)]) {
        throw new Error(`Document ${collectionName}/${docId} does not exist`);
      }
      store[collectionName][String(docId)] = {
        ...store[collectionName][String(docId)],
        ...structuredClone(patch)
      };
      saveStore(store);
    },
    async delete() {
      const store = loadStore();
      if (store[collectionName]) {
        delete store[collectionName][String(docId)];
        saveStore(store);
      }
    }
  };
}

function getLocalRbacFirestore() {
  return {
    __isLocalFallback: true,
    collection(name) {
      const q = makeQuery(String(name));
      return {
        ...q,
        doc(id) {
          return makeDocRef(String(name), id);
        }
      };
    },
    batch() {
      const ops = [];
      return {
        set(ref, data, opts) {
          ops.push({ type: "set", ref, data, opts });
        },
        update(ref, patch) {
          ops.push({ type: "update", ref, patch });
        },
        delete(ref) {
          ops.push({ type: "delete", ref });
        },
        async commit() {
          for (const op of ops) {
            if (op.type === "set") await op.ref.set(op.data, op.opts);
            else if (op.type === "update") await op.ref.update(op.patch);
            else if (op.type === "delete") await op.ref.delete();
          }
        }
      };
    }
  };
}

module.exports = { getLocalRbacFirestore };
