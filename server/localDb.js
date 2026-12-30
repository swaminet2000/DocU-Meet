import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getStorePath() {
  if (process.env.VERCEL) {
    return '/tmp/documeet-local-db.json';
  }
  return path.join(__dirname, 'local-db.json');
}

function clone(obj) {
  return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
}

function matchesCondition(docVal, cond) {
  if (cond instanceof RegExp) {
    return typeof docVal === 'string' && cond.test(docVal);
  }
  if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
    if ('$in' in cond) {
      return Array.isArray(cond.$in) && cond.$in.includes(docVal);
    }
    if ('$nin' in cond) {
      return Array.isArray(cond.$nin) && !cond.$nin.includes(docVal);
    }
    if ('$ne' in cond) {
      return docVal !== cond.$ne;
    }
    if ('$regex' in cond) {
      const re = cond.$regex instanceof RegExp ? cond.$regex : new RegExp(cond.$regex, cond.$options || '');
      return typeof docVal === 'string' && re.test(docVal);
    }
  }
  return docVal === cond;
}

function matchesQuery(doc, query = {}) {
  if (!query || Object.keys(query).length === 0) return true;
  for (const [key, cond] of Object.entries(query)) {
    if (key === '$or') {
      if (!Array.isArray(cond) || !cond.some((sub) => matchesQuery(doc, sub))) {
        return false;
      }
      continue;
    }
    if (key === '$and') {
      if (!Array.isArray(cond) || !cond.every((sub) => matchesQuery(doc, sub))) {
        return false;
      }
      continue;
    }
    if (!matchesCondition(doc[key], cond)) {
      return false;
    }
  }
  return true;
}

function applyProjection(doc, options) {
  const proj = options?.projection;
  if (!proj || Object.keys(proj).length === 0) return clone(doc);
  const keys = Object.keys(proj);
  const hasIncludes = keys.some((k) => k !== '_id' && proj[k]);
  if (hasIncludes) {
    const out = {};
    for (const k of keys) {
      if (proj[k] && k in doc) out[k] = clone(doc[k]);
    }
    return out;
  }
  const out = clone(doc);
  for (const k of keys) {
    if (!proj[k]) delete out[k];
  }
  return out;
}

function applyUpdate(doc, update) {
  if (!update || typeof update !== 'object') return doc;
  if (update.$set) {
    for (const [k, v] of Object.entries(update.$set)) {
      doc[k] = clone(v);
    }
  }
  if (update.$inc) {
    for (const [k, v] of Object.entries(update.$inc)) {
      doc[k] = Number(doc[k] || 0) + Number(v);
    }
  }
  if (update.$max) {
    for (const [k, v] of Object.entries(update.$max)) {
      doc[k] = doc[k] === undefined ? v : Math.max(Number(doc[k]), Number(v));
    }
  }
  return doc;
}

function sortDocs(docs, sortSpec) {
  if (!sortSpec || Object.keys(sortSpec).length === 0) return docs;
  const entries = Object.entries(sortSpec);
  return [...docs].sort((a, b) => {
    for (const [field, dir] of entries) {
      const av = a[field];
      const bv = b[field];
      if (av === bv) continue;
      if (av === undefined || av === null) return dir > 0 ? -1 : 1;
      if (bv === undefined || bv === null) return dir > 0 ? 1 : -1;
      if (av < bv) return dir > 0 ? -1 : 1;
      if (av > bv) return dir > 0 ? 1 : -1;
    }
    return 0;
  });
}

export function createLocalDb() {
  const storePath = getStorePath();
  let state = {};

  try {
    if (fs.existsSync(storePath)) {
      state = JSON.parse(fs.readFileSync(storePath, 'utf8')) || {};
    }
  } catch {
    state = {};
  }

  function persist() {
    try {
      fs.writeFileSync(storePath, JSON.stringify(state, null, 2), 'utf8');
    } catch {
      // Ignore write failures in constrained environments; in-memory state remains active
    }
  }

  function getArr(name) {
    if (!Array.isArray(state[name])) state[name] = [];
    return state[name];
  }

  return {
    collection(name) {
      return {
        async createIndex() {
          return `${name}_idx`;
        },

        async countDocuments(query = {}) {
          return getArr(name).filter((d) => matchesQuery(d, query)).length;
        },

        find(query = {}, options = {}) {
          let sortSpec = null;
          let limitVal = null;
          const cursor = {
            sort(spec) {
              sortSpec = spec;
              return cursor;
            },
            limit(n) {
              limitVal = n;
              return cursor;
            },
            async toArray() {
              let docs = getArr(name).filter((d) => matchesQuery(d, query));
              if (sortSpec) docs = sortDocs(docs, sortSpec);
              if (typeof limitVal === 'number') docs = docs.slice(0, limitVal);
              return docs.map((d) => applyProjection(d, options));
            }
          };
          return cursor;
        },

        async findOne(query = {}, options = {}) {
          const found = getArr(name).find((d) => matchesQuery(d, query));
          return found ? applyProjection(found, options) : null;
        },

        async insertOne(doc) {
          const arr = getArr(name);
          arr.push(clone(doc));
          persist();
          return { acknowledged: true, insertedId: doc._id ?? doc.id };
        },

        async insertMany(docs) {
          const arr = getArr(name);
          for (const d of docs) arr.push(clone(d));
          persist();
          return { acknowledged: true, insertedCount: docs.length };
        },

        async updateOne(query, update, options = {}) {
          const arr = getArr(name);
          const idx = arr.findIndex((d) => matchesQuery(d, query));
          if (idx === -1) {
            if (options.upsert) {
              const base = {};
              for (const [k, v] of Object.entries(query || {})) {
                if (!k.startsWith('$') && (typeof v !== 'object' || v === null)) {
                  base[k] = clone(v);
                }
              }
              applyUpdate(base, update);
              arr.push(base);
              persist();
              return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
            }
            return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
          }
          applyUpdate(arr[idx], update);
          persist();
          return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
        },

        async updateMany(query, update) {
          const arr = getArr(name);
          let count = 0;
          for (const d of arr) {
            if (matchesQuery(d, query)) {
              applyUpdate(d, update);
              count++;
            }
          }
          if (count > 0) persist();
          return { matchedCount: count, modifiedCount: count };
        },

        async deleteOne(query) {
          const arr = getArr(name);
          const idx = arr.findIndex((d) => matchesQuery(d, query));
          if (idx === -1) return { deletedCount: 0 };
          arr.splice(idx, 1);
          persist();
          return { deletedCount: 1 };
        },

        async deleteMany(query) {
          const arr = getArr(name);
          const before = arr.length;
          state[name] = arr.filter((d) => !matchesQuery(d, query));
          const deletedCount = before - state[name].length;
          if (deletedCount > 0) persist();
          return { deletedCount };
        },

        async findOneAndUpdate(query, update, options = {}) {
          const arr = getArr(name);
          const idx = arr.findIndex((d) => matchesQuery(d, query));
          if (idx === -1) {
            if (!options.upsert) return null;
            const base = {};
            for (const [k, v] of Object.entries(query || {})) {
              if (!k.startsWith('$') && (typeof v !== 'object' || v === null)) {
                base[k] = clone(v);
              }
            }
            applyUpdate(base, update);
            arr.push(base);
            persist();
            return clone(base);
          }
          const beforeDoc = clone(arr[idx]);
          applyUpdate(arr[idx], update);
          persist();
          return options.returnDocument === 'before' ? beforeDoc : clone(arr[idx]);
        },

        aggregate(pipeline = []) {
          return {
            async toArray() {
              let docs = getArr(name).map((d) => clone(d));
              for (const stage of pipeline) {
                if (stage.$match) {
                  docs = docs.filter((d) => matchesQuery(d, stage.$match));
                } else if (stage.$group) {
                  const spec = stage.$group;
                  const idExpr = spec._id;
                  const groups = new Map();
                  for (const d of docs) {
                    const keyVal =
                      typeof idExpr === 'string' && idExpr.startsWith('$')
                        ? d[idExpr.slice(1)]
                        : idExpr;
                    if (!groups.has(keyVal)) {
                      const entry = { _id: keyVal };
                      for (const [f, op] of Object.entries(spec)) {
                        if (f !== '_id' && op && typeof op === 'object' && '$sum' in op) {
                          entry[f] = 0;
                        }
                      }
                      groups.set(keyVal, entry);
                    }
                    const entry = groups.get(keyVal);
                    for (const [f, op] of Object.entries(spec)) {
                      if (f !== '_id' && op && typeof op === 'object' && '$sum' in op) {
                        entry[f] += typeof op.$sum === 'number' ? op.$sum : 1;
                      }
                    }
                  }
                  docs = Array.from(groups.values());
                } else if (stage.$sort) {
                  docs = sortDocs(docs, stage.$sort);
                } else if (typeof stage.$limit === 'number') {
                  docs = docs.slice(0, stage.$limit);
                }
              }
              return docs;
            }
          };
        }
      };
    }
  };
}
