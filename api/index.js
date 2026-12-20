import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/ws/lib/constants.js
var require_constants = __commonJS({
  "node_modules/ws/lib/constants.js"(exports, module) {
    "use strict";
    var BINARY_TYPES = ["nodebuffer", "arraybuffer", "fragments"];
    var hasBlob = typeof Blob !== "undefined";
    if (hasBlob) BINARY_TYPES.push("blob");
    module.exports = {
      BINARY_TYPES,
      CLOSE_TIMEOUT: 3e4,
      EMPTY_BUFFER: Buffer.alloc(0),
      GUID: "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
      hasBlob,
      kForOnEventAttribute: Symbol("kIsForOnEventAttribute"),
      kListener: Symbol("kListener"),
      kStatusCode: Symbol("status-code"),
      kWebSocket: Symbol("websocket"),
      NOOP: () => {
      }
    };
  }
});

// node_modules/ws/lib/buffer-util.js
var require_buffer_util = __commonJS({
  "node_modules/ws/lib/buffer-util.js"(exports, module) {
    "use strict";
    var { websocketMask, websocketUnmask } = __require("http");
    var {
      types: { isAnyArrayBuffer }
    } = __require("util");
    var { EMPTY_BUFFER } = require_constants();
    var FastBuffer = Buffer[Symbol.species];
    function concat(list, totalLength) {
      if (list.length === 0) return EMPTY_BUFFER;
      if (list.length === 1) return list[0];
      const target = Buffer.allocUnsafe(totalLength);
      let offset = 0;
      for (let i = 0; i < list.length; i++) {
        const buf = list[i];
        target.set(buf, offset);
        offset += buf.length;
      }
      if (offset < totalLength) {
        return new FastBuffer(target.buffer, target.byteOffset, offset);
      }
      return target;
    }
    function concatSlow(list, totalLength) {
      if (list.length === 0) return EMPTY_BUFFER;
      if (list.length === 1) {
        const buf = list[0];
        if (buf.length === buf.buffer.byteLength) return buf;
        const target2 = Buffer.allocUnsafeSlow(buf.length);
        target2.set(buf);
        return target2;
      }
      const target = Buffer.allocUnsafeSlow(totalLength);
      let offset = 0;
      for (let i = 0; i < list.length; i++) {
        const buf = list[i];
        target.set(buf, offset);
        offset += buf.length;
      }
      if (offset < totalLength) {
        return new FastBuffer(target.buffer, target.byteOffset, offset);
      }
      return target;
    }
    function _mask(source, mask, output, offset, length) {
      for (let i = 0; i < length; i++) {
        output[offset + i] = source[i] ^ mask[i & 3];
      }
    }
    function _unmask(buffer, mask) {
      for (let i = 0; i < buffer.length; i++) {
        buffer[i] ^= mask[i & 3];
      }
    }
    function toArrayBuffer(buf) {
      if (buf.length === buf.buffer.byteLength) {
        return buf.buffer;
      }
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
    }
    function toBuffer(data) {
      toBuffer.readOnly = true;
      if (Buffer.isBuffer(data)) return data;
      let buf;
      if (isAnyArrayBuffer(data)) {
        buf = new FastBuffer(data);
      } else if (ArrayBuffer.isView(data)) {
        buf = new FastBuffer(data.buffer, data.byteOffset, data.byteLength);
      } else {
        buf = Buffer.from(data);
        toBuffer.readOnly = false;
      }
      return buf;
    }
    module.exports = {
      concat,
      concatSlow,
      mask: _mask,
      toArrayBuffer,
      toBuffer,
      unmask: _unmask
    };
    if (websocketMask) {
      module.exports.mask = function(source, mask, output, offset, length) {
        if (length < 24) _mask(source, mask, output, offset, length);
        else websocketMask(source, mask, output, offset, length);
      };
      module.exports.unmask = function(buffer, mask) {
        if (buffer.length < 24) _unmask(buffer, mask);
        else websocketUnmask(buffer, mask);
      };
    } else if (!process.env.WS_NO_BUFFER_UTIL) {
      try {
        const bufferUtil = __require("bufferutil");
        module.exports.mask = function(source, mask, output, offset, length) {
          if (length < 48) _mask(source, mask, output, offset, length);
          else bufferUtil.mask(source, mask, output, offset, length);
        };
        module.exports.unmask = function(buffer, mask) {
          if (buffer.length < 32) _unmask(buffer, mask);
          else bufferUtil.unmask(buffer, mask);
        };
      } catch (e) {
      }
    }
  }
});

// node_modules/ws/lib/limiter.js
var require_limiter = __commonJS({
  "node_modules/ws/lib/limiter.js"(exports, module) {
    "use strict";
    var kDone = Symbol("kDone");
    var kRun = Symbol("kRun");
    var Limiter = class {
      /**
       * Creates a new `Limiter`.
       *
       * @param {Number} [concurrency=Infinity] The maximum number of jobs allowed
       *     to run concurrently
       */
      constructor(concurrency) {
        this[kDone] = () => {
          this.pending--;
          this[kRun]();
        };
        this.concurrency = concurrency || Infinity;
        this.jobs = [];
        this.pending = 0;
      }
      /**
       * Adds a job to the queue.
       *
       * @param {Function} job The job to run
       * @public
       */
      add(job) {
        this.jobs.push(job);
        this[kRun]();
      }
      /**
       * Removes a job from the queue and runs it if possible.
       *
       * @private
       */
      [kRun]() {
        if (this.pending === this.concurrency) return;
        if (this.jobs.length) {
          const job = this.jobs.shift();
          this.pending++;
          job(this[kDone]);
        }
      }
    };
    module.exports = Limiter;
  }
});

// node_modules/ws/lib/permessage-deflate.js
var require_permessage_deflate = __commonJS({
  "node_modules/ws/lib/permessage-deflate.js"(exports, module) {
    "use strict";
    var zlib2 = __require("zlib");
    var bufferUtil = require_buffer_util();
    var Limiter = require_limiter();
    var { kStatusCode } = require_constants();
    var FastBuffer = Buffer[Symbol.species];
    var TRAILER = Buffer.from([0, 0, 255, 255]);
    var kPerMessageDeflate = Symbol("permessage-deflate");
    var kTotalLength = Symbol("total-length");
    var kCallback = Symbol("callback");
    var kBuffers = Symbol("buffers");
    var kError = Symbol("error");
    var windowBitsRegex = /^(?:[89]|1[0-5])$/;
    var zlibLimiter;
    var PerMessageDeflate = class {
      /**
       * Creates a PerMessageDeflate instance.
       *
       * @param {Object} [options] Configuration options
       * @param {(Boolean|Number)} [options.clientMaxWindowBits] Advertise support
       *     for, or request, a custom client window size
       * @param {Boolean} [options.clientNoContextTakeover=false] Advertise/
       *     acknowledge disabling of client context takeover
       * @param {Number} [options.concurrencyLimit=10] The number of concurrent
       *     calls to zlib
       * @param {Boolean} [options.isServer=false] Create the instance in either
       *     server or client mode
       * @param {Number} [options.maxPayload=0] The maximum allowed message length
       * @param {(Boolean|Number)} [options.serverMaxWindowBits] Request/confirm the
       *     use of a custom server window size
       * @param {Boolean} [options.serverNoContextTakeover=false] Request/accept
       *     disabling of server context takeover
       * @param {Number} [options.threshold=1024] Size (in bytes) below which
       *     messages should not be compressed if context takeover is disabled
       * @param {Object} [options.zlibDeflateOptions] Options to pass to zlib on
       *     deflate
       * @param {Object} [options.zlibInflateOptions] Options to pass to zlib on
       *     inflate
       */
      constructor(options) {
        this._options = options || {};
        this._threshold = this._options.threshold !== void 0 ? this._options.threshold : 1024;
        this._maxPayload = this._options.maxPayload | 0;
        this._isServer = !!this._options.isServer;
        this._deflate = null;
        this._inflate = null;
        this.params = null;
        if (!zlibLimiter) {
          const concurrency = this._options.concurrencyLimit !== void 0 ? this._options.concurrencyLimit : 10;
          zlibLimiter = new Limiter(concurrency);
        }
      }
      /**
       * @type {String}
       */
      static get extensionName() {
        return "permessage-deflate";
      }
      /**
       * Create an extension negotiation offer.
       *
       * @return {Object} Extension parameters
       * @public
       */
      offer() {
        const params = {};
        if (this._options.serverNoContextTakeover) {
          params.server_no_context_takeover = true;
        }
        if (this._options.clientNoContextTakeover) {
          params.client_no_context_takeover = true;
        }
        if (this._options.serverMaxWindowBits) {
          params.server_max_window_bits = this._options.serverMaxWindowBits;
        }
        if (this._options.clientMaxWindowBits) {
          params.client_max_window_bits = this._options.clientMaxWindowBits;
        } else if (this._options.clientMaxWindowBits == null) {
          params.client_max_window_bits = true;
        }
        return params;
      }
      /**
       * Accept an extension negotiation offer/response.
       *
       * @param {Array} configurations The extension negotiation offers/response
       * @return {Object} Accepted configuration
       * @public
       */
      accept(configurations) {
        configurations = this.normalizeParams(configurations);
        this.params = this._isServer ? this.acceptAsServer(configurations) : this.acceptAsClient(configurations);
        return this.params;
      }
      /**
       * Releases all resources used by the extension.
       *
       * @public
       */
      cleanup() {
        if (this._inflate) {
          this._inflate.close();
          this._inflate = null;
        }
        if (this._deflate) {
          const callback = this._deflate[kCallback];
          this._deflate.close();
          this._deflate = null;
          if (callback) {
            callback(
              new Error(
                "The deflate stream was closed while data was being processed"
              )
            );
          }
        }
      }
      /**
       *  Accept an extension negotiation offer.
       *
       * @param {Array} offers The extension negotiation offers
       * @return {Object} Accepted configuration
       * @private
       */
      acceptAsServer(offers) {
        const opts = this._options;
        const accepted = offers.find((params) => {
          if (opts.serverNoContextTakeover === false && params.server_no_context_takeover || params.server_max_window_bits && (opts.serverMaxWindowBits === false || typeof opts.serverMaxWindowBits === "number" && opts.serverMaxWindowBits > params.server_max_window_bits) || typeof opts.clientMaxWindowBits === "number" && (typeof params.client_max_window_bits === "number" ? opts.clientMaxWindowBits > params.client_max_window_bits : !params.client_max_window_bits)) {
            return false;
          }
          return true;
        });
        if (!accepted) {
          throw new Error("None of the extension offers can be accepted");
        }
        if (opts.serverNoContextTakeover) {
          accepted.server_no_context_takeover = true;
        }
        if (opts.clientNoContextTakeover) {
          accepted.client_no_context_takeover = true;
        }
        if (typeof opts.serverMaxWindowBits === "number") {
          accepted.server_max_window_bits = opts.serverMaxWindowBits;
        }
        if (typeof opts.clientMaxWindowBits === "number") {
          accepted.client_max_window_bits = opts.clientMaxWindowBits;
        } else if (accepted.client_max_window_bits === true || opts.clientMaxWindowBits === false) {
          delete accepted.client_max_window_bits;
        }
        return accepted;
      }
      /**
       * Accept the extension negotiation response.
       *
       * @param {Array} response The extension negotiation response
       * @return {Object} Accepted configuration
       * @private
       */
      acceptAsClient(response) {
        if (response.length > 1) {
          throw new Error("Multiple extension negotiation responses");
        }
        const params = response[0];
        if (!params.client_no_context_takeover) {
          if (this._options.clientNoContextTakeover) {
            params.client_no_context_takeover = true;
          }
        } else if (this._options.clientNoContextTakeover === false) {
          throw new Error('Unexpected parameter "client_no_context_takeover"');
        }
        if (this._options.serverNoContextTakeover && !params.server_no_context_takeover) {
          throw new Error('Missing parameter "server_no_context_takeover"');
        }
        if (!params.client_max_window_bits) {
          if (typeof this._options.clientMaxWindowBits === "number") {
            params.client_max_window_bits = this._options.clientMaxWindowBits;
          }
        } else if (this._options.clientMaxWindowBits === false || typeof this._options.clientMaxWindowBits === "number" && params.client_max_window_bits > this._options.clientMaxWindowBits) {
          throw new Error(
            'Unexpected or invalid parameter "client_max_window_bits"'
          );
        }
        if (typeof this._options.serverMaxWindowBits === "number" && (!params.server_max_window_bits || params.server_max_window_bits > this._options.serverMaxWindowBits)) {
          throw new Error('Missing or invalid parameter "server_max_window_bits"');
        }
        return params;
      }
      /**
       * Normalize parameters.
       *
       * @param {Array} configurations The extension negotiation offers/response
       * @return {Array} The offers/response with normalized parameters
       * @private
       */
      normalizeParams(configurations) {
        configurations.forEach((params) => {
          Object.keys(params).forEach((key) => {
            let value = params[key];
            if (value.length > 1) {
              throw new Error(`Parameter "${key}" must have only a single value`);
            }
            value = value[0];
            if (key === "client_max_window_bits") {
              if (value !== true) {
                if (!windowBitsRegex.test(value)) {
                  throw new TypeError(
                    `Invalid value for parameter "${key}": ${value}`
                  );
                }
                value = +value;
              } else if (!this._isServer) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
            } else if (key === "server_max_window_bits") {
              if (!windowBitsRegex.test(value)) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
              value = +value;
            } else if (key === "client_no_context_takeover" || key === "server_no_context_takeover") {
              if (value !== true) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
            } else {
              throw new Error(`Unknown parameter "${key}"`);
            }
            params[key] = value;
          });
        });
        return configurations;
      }
      /**
       * Decompress data. Concurrency limited.
       *
       * @param {Buffer} data Compressed data
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @public
       */
      decompress(data, fin, callback) {
        zlibLimiter.add((done) => {
          this._decompress(data, fin, (err, result) => {
            done();
            callback(err, result);
          });
        });
      }
      /**
       * Compress data. Concurrency limited.
       *
       * @param {(Buffer|String)} data Data to compress
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @public
       */
      compress(data, fin, callback) {
        zlibLimiter.add((done) => {
          this._compress(data, fin, (err, result) => {
            done();
            callback(err, result);
          });
        });
      }
      /**
       * Decompress data.
       *
       * @param {Buffer} data Compressed data
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @private
       */
      _decompress(data, fin, callback) {
        const endpoint = this._isServer ? "client" : "server";
        if (!this._inflate) {
          const key = `${endpoint}_max_window_bits`;
          const windowBits = typeof this.params[key] !== "number" ? zlib2.Z_DEFAULT_WINDOWBITS : this.params[key];
          this._inflate = zlib2.createInflateRaw({
            ...this._options.zlibInflateOptions,
            windowBits
          });
          this._inflate[kPerMessageDeflate] = this;
          this._inflate[kTotalLength] = 0;
          this._inflate[kBuffers] = [];
          this._inflate.on("error", inflateOnError);
          this._inflate.on("data", inflateOnData);
        }
        this._inflate[kCallback] = callback;
        this._inflate.write(data);
        if (fin) this._inflate.write(TRAILER);
        this._inflate.flush(() => {
          const err = this._inflate[kError];
          if (err) {
            this._inflate.close();
            this._inflate = null;
            callback(err);
            return;
          }
          const concat = fin ? bufferUtil.concat : bufferUtil.concatSlow;
          const data2 = concat(this._inflate[kBuffers], this._inflate[kTotalLength]);
          if (this._inflate._readableState.endEmitted) {
            this._inflate.close();
            this._inflate = null;
          } else {
            this._inflate[kTotalLength] = 0;
            this._inflate[kBuffers] = [];
            if (fin && this.params[`${endpoint}_no_context_takeover`]) {
              this._inflate.reset();
            }
          }
          callback(null, data2);
        });
      }
      /**
       * Compress data.
       *
       * @param {(Buffer|String)} data Data to compress
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @private
       */
      _compress(data, fin, callback) {
        const endpoint = this._isServer ? "server" : "client";
        if (!this._deflate) {
          const key = `${endpoint}_max_window_bits`;
          const windowBits = typeof this.params[key] !== "number" ? zlib2.Z_DEFAULT_WINDOWBITS : this.params[key];
          this._deflate = zlib2.createDeflateRaw({
            ...this._options.zlibDeflateOptions,
            windowBits
          });
          this._deflate[kTotalLength] = 0;
          this._deflate[kBuffers] = [];
          this._deflate.on("data", deflateOnData);
        }
        this._deflate[kCallback] = callback;
        this._deflate.write(data);
        this._deflate.flush(zlib2.Z_SYNC_FLUSH, () => {
          if (!this._deflate) {
            return;
          }
          let data2 = bufferUtil.concat(
            this._deflate[kBuffers],
            this._deflate[kTotalLength]
          );
          if (fin) {
            data2 = new FastBuffer(data2.buffer, data2.byteOffset, data2.length - 4);
          }
          this._deflate[kCallback] = null;
          this._deflate[kTotalLength] = 0;
          this._deflate[kBuffers] = [];
          if (fin && this.params[`${endpoint}_no_context_takeover`]) {
            this._deflate.reset();
          }
          callback(null, data2);
        });
      }
    };
    module.exports = PerMessageDeflate;
    function deflateOnData(chunk) {
      this[kBuffers].push(chunk);
      this[kTotalLength] += chunk.length;
    }
    function inflateOnData(chunk) {
      this[kTotalLength] += chunk.length;
      if (this[kPerMessageDeflate]._maxPayload < 1 || this[kTotalLength] <= this[kPerMessageDeflate]._maxPayload) {
        this[kBuffers].push(chunk);
        return;
      }
      this[kError] = new RangeError("Max payload size exceeded");
      this[kError].code = "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH";
      this[kError][kStatusCode] = 1009;
      this.removeListener("data", inflateOnData);
      this.reset();
    }
    function inflateOnError(err) {
      this[kPerMessageDeflate]._inflate = null;
      if (this[kError]) {
        this[kCallback](this[kError]);
        return;
      }
      err[kStatusCode] = 1007;
      this[kCallback](err);
    }
  }
});

// node_modules/ws/lib/validation.js
var require_validation = __commonJS({
  "node_modules/ws/lib/validation.js"(exports, module) {
    "use strict";
    var { isUtf8 } = __require("buffer");
    var { hasBlob } = require_constants();
    var tokenChars = [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      // 0 - 15
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      // 16 - 31
      0,
      1,
      0,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      1,
      1,
      0,
      1,
      1,
      0,
      // 32 - 47
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      0,
      0,
      0,
      0,
      // 48 - 63
      0,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      // 64 - 79
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      0,
      1,
      1,
      // 80 - 95
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      // 96 - 111
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      1,
      0,
      1,
      0
      // 112 - 127
    ];
    function isValidStatusCode(code) {
      return code >= 1e3 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006 || code >= 3e3 && code <= 4999;
    }
    function _isValidUTF8(buf) {
      const len = buf.length;
      let i = 0;
      while (i < len) {
        if ((buf[i] & 128) === 0) {
          i++;
        } else if ((buf[i] & 224) === 192) {
          if (i + 1 === len || (buf[i + 1] & 192) !== 128 || (buf[i] & 254) === 192) {
            return false;
          }
          i += 2;
        } else if ((buf[i] & 240) === 224) {
          if (i + 2 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || buf[i] === 224 && (buf[i + 1] & 224) === 128 || // Overlong
          buf[i] === 237 && (buf[i + 1] & 224) === 160) {
            return false;
          }
          i += 3;
        } else if ((buf[i] & 248) === 240) {
          if (i + 3 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || (buf[i + 3] & 192) !== 128 || buf[i] === 240 && (buf[i + 1] & 240) === 128 || // Overlong
          buf[i] === 244 && buf[i + 1] > 143 || buf[i] > 244) {
            return false;
          }
          i += 4;
        } else {
          return false;
        }
      }
      return true;
    }
    function isBlob(value) {
      return hasBlob && typeof value === "object" && typeof value.arrayBuffer === "function" && typeof value.type === "string" && typeof value.stream === "function" && (value[Symbol.toStringTag] === "Blob" || value[Symbol.toStringTag] === "File");
    }
    module.exports = {
      isBlob,
      isValidStatusCode,
      isValidUTF8: _isValidUTF8,
      tokenChars
    };
    if (isUtf8) {
      module.exports.isValidUTF8 = function(buf) {
        return buf.length < 24 ? _isValidUTF8(buf) : isUtf8(buf);
      };
    } else if (!process.env.WS_NO_UTF_8_VALIDATE) {
      try {
        const isValidUTF8 = __require("utf-8-validate");
        module.exports.isValidUTF8 = function(buf) {
          return buf.length < 32 ? _isValidUTF8(buf) : isValidUTF8(buf);
        };
      } catch (e) {
      }
    }
  }
});

// node_modules/ws/lib/receiver.js
var require_receiver = __commonJS({
  "node_modules/ws/lib/receiver.js"(exports, module) {
    "use strict";
    var { Writable } = __require("stream");
    var PerMessageDeflate = require_permessage_deflate();
    var {
      BINARY_TYPES,
      EMPTY_BUFFER,
      kStatusCode,
      kWebSocket
    } = require_constants();
    var { concat, toArrayBuffer, unmask } = require_buffer_util();
    var { isValidStatusCode, isValidUTF8 } = require_validation();
    var FastBuffer = Buffer[Symbol.species];
    var GET_INFO = 0;
    var GET_PAYLOAD_LENGTH_16 = 1;
    var GET_PAYLOAD_LENGTH_64 = 2;
    var GET_MASK = 3;
    var GET_DATA = 4;
    var INFLATING = 5;
    var DEFER_EVENT = 6;
    var Receiver = class extends Writable {
      /**
       * Creates a Receiver instance.
       *
       * @param {Object} [options] Options object
       * @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {String} [options.binaryType=nodebuffer] The type for binary data
       * @param {Object} [options.extensions] An object containing the negotiated
       *     extensions
       * @param {Boolean} [options.isServer=false] Specifies whether to operate in
       *     client or server mode
       * @param {Number} [options.maxBufferedChunks=0] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=0] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=0] The maximum allowed message length
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       */
      constructor(options = {}) {
        super();
        this._allowSynchronousEvents = options.allowSynchronousEvents !== void 0 ? options.allowSynchronousEvents : true;
        this._binaryType = options.binaryType || BINARY_TYPES[0];
        this._extensions = options.extensions || {};
        this._isServer = !!options.isServer;
        this._maxBufferedChunks = options.maxBufferedChunks | 0;
        this._maxFragments = options.maxFragments | 0;
        this._maxPayload = options.maxPayload | 0;
        this._skipUTF8Validation = !!options.skipUTF8Validation;
        this[kWebSocket] = void 0;
        this._bufferedBytes = 0;
        this._buffers = [];
        this._compressed = false;
        this._payloadLength = 0;
        this._mask = void 0;
        this._fragmented = 0;
        this._masked = false;
        this._fin = false;
        this._opcode = 0;
        this._totalPayloadLength = 0;
        this._messageLength = 0;
        this._numFragments = 0;
        this._fragments = [];
        this._errored = false;
        this._loop = false;
        this._state = GET_INFO;
      }
      /**
       * Implements `Writable.prototype._write()`.
       *
       * @param {Buffer} chunk The chunk of data to write
       * @param {String} encoding The character encoding of `chunk`
       * @param {Function} cb Callback
       * @private
       */
      _write(chunk, encoding, cb) {
        if (this._errored || this._opcode === 8 && this._state === GET_INFO) {
          cb();
          return;
        }
        if (this._maxBufferedChunks > 0 && this._buffers.length >= this._maxBufferedChunks) {
          cb(
            this.createError(
              RangeError,
              "Too many buffered chunks",
              false,
              1008,
              "WS_ERR_TOO_MANY_BUFFERED_PARTS"
            )
          );
          return;
        }
        this._bufferedBytes += chunk.length;
        this._buffers.push(chunk);
        this.startLoop(cb);
      }
      /**
       * Consumes `n` bytes from the buffered data.
       *
       * @param {Number} n The number of bytes to consume
       * @return {Buffer} The consumed bytes
       * @private
       */
      consume(n) {
        this._bufferedBytes -= n;
        if (n === this._buffers[0].length) {
          const buf = this._buffers.shift();
          if (!this._fin && !this._compressed && this._state === GET_DATA && buf.length !== buf.buffer.byteLength) {
            const dst2 = Buffer.allocUnsafeSlow(n);
            dst2.set(buf);
            return dst2;
          }
          return buf;
        }
        if (n < this._buffers[0].length) {
          const buf = this._buffers[0];
          this._buffers[0] = new FastBuffer(
            buf.buffer,
            buf.byteOffset + n,
            buf.length - n
          );
          if (!this._fin && !this._compressed && this._state === GET_DATA) {
            const dst2 = Buffer.allocUnsafeSlow(n);
            dst2.set(new Uint8Array(buf.buffer, buf.byteOffset, n));
            return dst2;
          }
          return new FastBuffer(buf.buffer, buf.byteOffset, n);
        }
        let dst;
        if (!this._fin && !this._compressed && this._state === GET_DATA) {
          dst = Buffer.allocUnsafeSlow(n);
        } else {
          dst = Buffer.allocUnsafe(n);
        }
        do {
          const buf = this._buffers[0];
          const offset = dst.length - n;
          if (n >= buf.length) {
            dst.set(this._buffers.shift(), offset);
          } else {
            dst.set(new Uint8Array(buf.buffer, buf.byteOffset, n), offset);
            this._buffers[0] = new FastBuffer(
              buf.buffer,
              buf.byteOffset + n,
              buf.length - n
            );
          }
          n -= buf.length;
        } while (n > 0);
        return dst;
      }
      /**
       * Starts the parsing loop.
       *
       * @param {Function} cb Callback
       * @private
       */
      startLoop(cb) {
        this._loop = true;
        do {
          switch (this._state) {
            case GET_INFO:
              this.getInfo(cb);
              break;
            case GET_PAYLOAD_LENGTH_16:
              this.getPayloadLength16(cb);
              break;
            case GET_PAYLOAD_LENGTH_64:
              this.getPayloadLength64(cb);
              break;
            case GET_MASK:
              this.getMask();
              break;
            case GET_DATA:
              this.getData(cb);
              break;
            case INFLATING:
            case DEFER_EVENT:
              this._loop = false;
              return;
          }
        } while (this._loop);
        if (!this._errored) cb();
      }
      /**
       * Reads the first two bytes of a frame.
       *
       * @param {Function} cb Callback
       * @private
       */
      getInfo(cb) {
        if (this._bufferedBytes < 2) {
          this._loop = false;
          return;
        }
        let buf = this._buffers[0];
        if (buf.length > 2) {
          this._bufferedBytes -= 2;
          this._buffers[0] = new FastBuffer(
            buf.buffer,
            buf.byteOffset + 2,
            buf.length - 2
          );
        } else {
          buf = this.consume(2);
        }
        if ((buf[0] & 48) !== 0) {
          const error = this.createError(
            RangeError,
            "RSV2 and RSV3 must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_RSV_2_3"
          );
          cb(error);
          return;
        }
        const compressed = (buf[0] & 64) === 64;
        if (compressed && !this._extensions[PerMessageDeflate.extensionName]) {
          const error = this.createError(
            RangeError,
            "RSV1 must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_RSV_1"
          );
          cb(error);
          return;
        }
        this._fin = (buf[0] & 128) === 128;
        this._opcode = buf[0] & 15;
        this._payloadLength = buf[1] & 127;
        if (this._opcode === 0) {
          if (compressed) {
            const error = this.createError(
              RangeError,
              "RSV1 must be clear",
              true,
              1002,
              "WS_ERR_UNEXPECTED_RSV_1"
            );
            cb(error);
            return;
          }
          if (!this._fragmented) {
            const error = this.createError(
              RangeError,
              "invalid opcode 0",
              true,
              1002,
              "WS_ERR_INVALID_OPCODE"
            );
            cb(error);
            return;
          }
          this._opcode = this._fragmented;
        } else if (this._opcode === 1 || this._opcode === 2) {
          if (this._fragmented) {
            const error = this.createError(
              RangeError,
              `invalid opcode ${this._opcode}`,
              true,
              1002,
              "WS_ERR_INVALID_OPCODE"
            );
            cb(error);
            return;
          }
          this._compressed = compressed;
        } else if (this._opcode > 7 && this._opcode < 11) {
          if (!this._fin) {
            const error = this.createError(
              RangeError,
              "FIN must be set",
              true,
              1002,
              "WS_ERR_EXPECTED_FIN"
            );
            cb(error);
            return;
          }
          if (compressed) {
            const error = this.createError(
              RangeError,
              "RSV1 must be clear",
              true,
              1002,
              "WS_ERR_UNEXPECTED_RSV_1"
            );
            cb(error);
            return;
          }
          if (this._payloadLength > 125 || this._opcode === 8 && this._payloadLength === 1) {
            const error = this.createError(
              RangeError,
              `invalid payload length ${this._payloadLength}`,
              true,
              1002,
              "WS_ERR_INVALID_CONTROL_PAYLOAD_LENGTH"
            );
            cb(error);
            return;
          }
        } else {
          const error = this.createError(
            RangeError,
            `invalid opcode ${this._opcode}`,
            true,
            1002,
            "WS_ERR_INVALID_OPCODE"
          );
          cb(error);
          return;
        }
        if (!this._fin && !this._fragmented) this._fragmented = this._opcode;
        this._masked = (buf[1] & 128) === 128;
        if (this._isServer) {
          if (!this._masked) {
            const error = this.createError(
              RangeError,
              "MASK must be set",
              true,
              1002,
              "WS_ERR_EXPECTED_MASK"
            );
            cb(error);
            return;
          }
        } else if (this._masked) {
          const error = this.createError(
            RangeError,
            "MASK must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_MASK"
          );
          cb(error);
          return;
        }
        if (this._payloadLength === 126) this._state = GET_PAYLOAD_LENGTH_16;
        else if (this._payloadLength === 127) this._state = GET_PAYLOAD_LENGTH_64;
        else this.haveLength(cb);
      }
      /**
       * Gets extended payload length (7+16).
       *
       * @param {Function} cb Callback
       * @private
       */
      getPayloadLength16(cb) {
        if (this._bufferedBytes < 2) {
          this._loop = false;
          return;
        }
        this._payloadLength = this.consume(2).readUInt16BE(0);
        this.haveLength(cb);
      }
      /**
       * Gets extended payload length (7+64).
       *
       * @param {Function} cb Callback
       * @private
       */
      getPayloadLength64(cb) {
        if (this._bufferedBytes < 8) {
          this._loop = false;
          return;
        }
        const buf = this.consume(8);
        const num = buf.readUInt32BE(0);
        if (num > Math.pow(2, 53 - 32) - 1) {
          const error = this.createError(
            RangeError,
            "Unsupported WebSocket frame: payload length > 2^53 - 1",
            false,
            1009,
            "WS_ERR_UNSUPPORTED_DATA_PAYLOAD_LENGTH"
          );
          cb(error);
          return;
        }
        this._payloadLength = num * Math.pow(2, 32) + buf.readUInt32BE(4);
        this.haveLength(cb);
      }
      /**
       * Payload length has been read.
       *
       * @param {Function} cb Callback
       * @private
       */
      haveLength(cb) {
        if (this._payloadLength && this._opcode < 8) {
          this._totalPayloadLength += this._payloadLength;
          if (this._totalPayloadLength > this._maxPayload && this._maxPayload > 0) {
            const error = this.createError(
              RangeError,
              "Max payload size exceeded",
              false,
              1009,
              "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"
            );
            cb(error);
            return;
          }
        }
        if (this._masked) this._state = GET_MASK;
        else this._state = GET_DATA;
      }
      /**
       * Reads mask bytes.
       *
       * @private
       */
      getMask() {
        if (this._bufferedBytes < 4) {
          this._loop = false;
          return;
        }
        this._mask = this.consume(4);
        this._state = GET_DATA;
      }
      /**
       * Reads data bytes.
       *
       * @param {Function} cb Callback
       * @private
       */
      getData(cb) {
        let data = EMPTY_BUFFER;
        if (this._payloadLength) {
          if (this._bufferedBytes < this._payloadLength) {
            this._loop = false;
            return;
          }
          data = this.consume(this._payloadLength);
          if (this._masked && (this._mask[0] | this._mask[1] | this._mask[2] | this._mask[3]) !== 0) {
            unmask(data, this._mask);
          }
        }
        this._mask = void 0;
        if (this._opcode > 7) {
          this.controlMessage(data, cb);
          return;
        }
        if (this._maxFragments > 0 && ++this._numFragments > this._maxFragments) {
          const error = this.createError(
            RangeError,
            "Too many message fragments",
            false,
            1008,
            "WS_ERR_TOO_MANY_BUFFERED_PARTS"
          );
          cb(error);
          return;
        }
        if (this._compressed) {
          this._state = INFLATING;
          this.decompress(data, cb);
          return;
        }
        if (data.length) {
          this._messageLength = this._totalPayloadLength;
          this._fragments.push(data);
        }
        this.dataMessage(cb);
      }
      /**
       * Decompresses data.
       *
       * @param {Buffer} data Compressed data
       * @param {Function} cb Callback
       * @private
       */
      decompress(data, cb) {
        const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
        perMessageDeflate.decompress(data, this._fin, (err, buf) => {
          if (err) return cb(err);
          if (buf.length) {
            this._messageLength += buf.length;
            if (this._messageLength > this._maxPayload && this._maxPayload > 0) {
              const error = this.createError(
                RangeError,
                "Max payload size exceeded",
                false,
                1009,
                "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"
              );
              cb(error);
              return;
            }
            this._fragments.push(buf);
          }
          this.dataMessage(cb);
          if (this._state === GET_INFO) this.startLoop(cb);
        });
      }
      /**
       * Handles a data message.
       *
       * @param {Function} cb Callback
       * @private
       */
      dataMessage(cb) {
        if (!this._fin) {
          this._state = GET_INFO;
          return;
        }
        const messageLength = this._messageLength;
        const fragments = this._fragments;
        this._totalPayloadLength = 0;
        this._messageLength = 0;
        this._fragmented = 0;
        this._numFragments = 0;
        this._fragments = [];
        if (this._opcode === 2) {
          let data;
          if (this._binaryType === "nodebuffer") {
            data = concat(fragments, messageLength);
          } else if (this._binaryType === "arraybuffer") {
            data = toArrayBuffer(concat(fragments, messageLength));
          } else if (this._binaryType === "blob") {
            data = new Blob(fragments);
          } else {
            data = fragments;
          }
          if (this._allowSynchronousEvents) {
            this.emit("message", data, true);
            this._state = GET_INFO;
          } else {
            this._state = DEFER_EVENT;
            setImmediate(() => {
              this.emit("message", data, true);
              this._state = GET_INFO;
              this.startLoop(cb);
            });
          }
        } else {
          const buf = concat(fragments, messageLength);
          if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
            const error = this.createError(
              Error,
              "invalid UTF-8 sequence",
              true,
              1007,
              "WS_ERR_INVALID_UTF8"
            );
            cb(error);
            return;
          }
          if (this._state === INFLATING || this._allowSynchronousEvents) {
            this.emit("message", buf, false);
            this._state = GET_INFO;
          } else {
            this._state = DEFER_EVENT;
            setImmediate(() => {
              this.emit("message", buf, false);
              this._state = GET_INFO;
              this.startLoop(cb);
            });
          }
        }
      }
      /**
       * Handles a control message.
       *
       * @param {Buffer} data Data to handle
       * @return {(Error|RangeError|undefined)} A possible error
       * @private
       */
      controlMessage(data, cb) {
        if (this._opcode === 8) {
          if (data.length === 0) {
            this._loop = false;
            this.emit("conclude", 1005, EMPTY_BUFFER);
            this.end();
          } else {
            const code = data.readUInt16BE(0);
            if (!isValidStatusCode(code)) {
              const error = this.createError(
                RangeError,
                `invalid status code ${code}`,
                true,
                1002,
                "WS_ERR_INVALID_CLOSE_CODE"
              );
              cb(error);
              return;
            }
            const buf = new FastBuffer(
              data.buffer,
              data.byteOffset + 2,
              data.length - 2
            );
            if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
              const error = this.createError(
                Error,
                "invalid UTF-8 sequence",
                true,
                1007,
                "WS_ERR_INVALID_UTF8"
              );
              cb(error);
              return;
            }
            this._loop = false;
            this.emit("conclude", code, buf);
            this.end();
          }
          this._state = GET_INFO;
          return;
        }
        if (this._allowSynchronousEvents) {
          this.emit(this._opcode === 9 ? "ping" : "pong", data);
          this._state = GET_INFO;
        } else {
          this._state = DEFER_EVENT;
          setImmediate(() => {
            this.emit(this._opcode === 9 ? "ping" : "pong", data);
            this._state = GET_INFO;
            this.startLoop(cb);
          });
        }
      }
      /**
       * Builds an error object.
       *
       * @param {function(new:Error|RangeError)} ErrorCtor The error constructor
       * @param {String} message The error message
       * @param {Boolean} prefix Specifies whether or not to add a default prefix to
       *     `message`
       * @param {Number} statusCode The status code
       * @param {String} errorCode The exposed error code
       * @return {(Error|RangeError)} The error
       * @private
       */
      createError(ErrorCtor, message, prefix, statusCode, errorCode) {
        this._loop = false;
        this._errored = true;
        const err = new ErrorCtor(
          prefix ? `Invalid WebSocket frame: ${message}` : message
        );
        Error.captureStackTrace(err, this.createError);
        err.code = errorCode;
        err[kStatusCode] = statusCode;
        return err;
      }
    };
    module.exports = Receiver;
  }
});

// node_modules/ws/lib/sender.js
var require_sender = __commonJS({
  "node_modules/ws/lib/sender.js"(exports, module) {
    "use strict";
    var { Duplex } = __require("stream");
    var { randomFillSync } = __require("crypto");
    var {
      types: { isUint8Array }
    } = __require("util");
    var PerMessageDeflate = require_permessage_deflate();
    var { EMPTY_BUFFER, kWebSocket, NOOP } = require_constants();
    var { isBlob, isValidStatusCode } = require_validation();
    var { mask: applyMask, toBuffer } = require_buffer_util();
    var kByteLength = Symbol("kByteLength");
    var maskBuffer = Buffer.alloc(4);
    var RANDOM_POOL_SIZE = 8 * 1024;
    var randomPool;
    var randomPoolPointer = RANDOM_POOL_SIZE;
    var DEFAULT = 0;
    var DEFLATING = 1;
    var GET_BLOB_DATA = 2;
    var Sender = class _Sender {
      /**
       * Creates a Sender instance.
       *
       * @param {Duplex} socket The connection socket
       * @param {Object} [extensions] An object containing the negotiated extensions
       * @param {Function} [generateMask] The function used to generate the masking
       *     key
       */
      constructor(socket, extensions, generateMask) {
        this._extensions = extensions || {};
        if (generateMask) {
          this._generateMask = generateMask;
          this._maskBuffer = Buffer.alloc(4);
        }
        this._socket = socket;
        this._firstFragment = true;
        this._compress = false;
        this._bufferedBytes = 0;
        this._queue = [];
        this._state = DEFAULT;
        this.onerror = NOOP;
        this[kWebSocket] = void 0;
      }
      /**
       * Frames a piece of data according to the HyBi WebSocket protocol.
       *
       * @param {(Buffer|String)} data The data to frame
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @return {(Buffer|String)[]} The framed data
       * @public
       */
      static frame(data, options) {
        let mask;
        let merge = false;
        let offset = 2;
        let skipMasking = false;
        if (options.mask) {
          mask = options.maskBuffer || maskBuffer;
          if (options.generateMask) {
            options.generateMask(mask);
          } else {
            if (randomPoolPointer === RANDOM_POOL_SIZE) {
              if (randomPool === void 0) {
                randomPool = Buffer.alloc(RANDOM_POOL_SIZE);
              }
              randomFillSync(randomPool, 0, RANDOM_POOL_SIZE);
              randomPoolPointer = 0;
            }
            mask[0] = randomPool[randomPoolPointer++];
            mask[1] = randomPool[randomPoolPointer++];
            mask[2] = randomPool[randomPoolPointer++];
            mask[3] = randomPool[randomPoolPointer++];
          }
          skipMasking = (mask[0] | mask[1] | mask[2] | mask[3]) === 0;
          offset = 6;
        }
        let dataLength;
        if (typeof data === "string") {
          if ((!options.mask || skipMasking) && options[kByteLength] !== void 0) {
            dataLength = options[kByteLength];
          } else {
            data = Buffer.from(data);
            dataLength = data.length;
          }
        } else {
          dataLength = data.length;
          merge = options.mask && options.readOnly && !skipMasking;
        }
        let payloadLength = dataLength;
        if (dataLength >= 65536) {
          offset += 8;
          payloadLength = 127;
        } else if (dataLength > 125) {
          offset += 2;
          payloadLength = 126;
        }
        const target = Buffer.allocUnsafe(merge ? dataLength + offset : offset);
        target[0] = options.fin ? options.opcode | 128 : options.opcode;
        if (options.rsv1) target[0] |= 64;
        target[1] = payloadLength;
        if (payloadLength === 126) {
          target.writeUInt16BE(dataLength, 2);
        } else if (payloadLength === 127) {
          target[2] = target[3] = 0;
          target.writeUIntBE(dataLength, 4, 6);
        }
        if (!options.mask) {
          return dataLength ? [target, data] : [target];
        }
        target[1] |= 128;
        target[offset - 4] = mask[0];
        target[offset - 3] = mask[1];
        target[offset - 2] = mask[2];
        target[offset - 1] = mask[3];
        if (!dataLength) return [target];
        if (skipMasking) return [target, data];
        if (merge) {
          applyMask(data, mask, target, offset, dataLength);
          return [target];
        }
        applyMask(data, mask, data, 0, dataLength);
        return [target, data];
      }
      /**
       * Sends a close message to the other peer.
       *
       * @param {Number} [code] The status code component of the body
       * @param {(String|Buffer)} [data] The message component of the body
       * @param {Boolean} [mask=false] Specifies whether or not to mask the message
       * @param {Function} [cb] Callback
       * @public
       */
      close(code, data, mask, cb) {
        let buf;
        if (code === void 0) {
          buf = EMPTY_BUFFER;
        } else if (typeof code !== "number" || !isValidStatusCode(code)) {
          throw new TypeError("First argument must be a valid error code number");
        } else if (data === void 0 || !data.length) {
          buf = Buffer.allocUnsafe(2);
          buf.writeUInt16BE(code, 0);
        } else {
          const length = Buffer.byteLength(data);
          if (length > 123) {
            throw new RangeError("The message must not be greater than 123 bytes");
          }
          buf = Buffer.allocUnsafe(2 + length);
          buf.writeUInt16BE(code, 0);
          if (typeof data === "string") {
            buf.write(data, 2);
          } else if (isUint8Array(data)) {
            buf.set(data, 2);
          } else {
            throw new TypeError("Second argument must be a string or a Uint8Array");
          }
        }
        const options = {
          [kByteLength]: buf.length,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 8,
          readOnly: false,
          rsv1: false
        };
        if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, buf, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(buf, options), cb);
        }
      }
      /**
       * Sends a ping message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Boolean} [mask=false] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback
       * @public
       */
      ping(data, mask, cb) {
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (byteLength > 125) {
          throw new RangeError("The data size must not be greater than 125 bytes");
        }
        const options = {
          [kByteLength]: byteLength,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 9,
          readOnly,
          rsv1: false
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, false, options, cb]);
          } else {
            this.getBlobData(data, false, options, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(data, options), cb);
        }
      }
      /**
       * Sends a pong message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Boolean} [mask=false] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback
       * @public
       */
      pong(data, mask, cb) {
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (byteLength > 125) {
          throw new RangeError("The data size must not be greater than 125 bytes");
        }
        const options = {
          [kByteLength]: byteLength,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 10,
          readOnly,
          rsv1: false
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, false, options, cb]);
          } else {
            this.getBlobData(data, false, options, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(data, options), cb);
        }
      }
      /**
       * Sends a data message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Object} options Options object
       * @param {Boolean} [options.binary=false] Specifies whether `data` is binary
       *     or text
       * @param {Boolean} [options.compress=false] Specifies whether or not to
       *     compress `data`
       * @param {Boolean} [options.fin=false] Specifies whether the fragment is the
       *     last one
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Function} [cb] Callback
       * @public
       */
      send(data, options, cb) {
        const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
        let opcode = options.binary ? 2 : 1;
        let rsv1 = options.compress;
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (this._firstFragment) {
          this._firstFragment = false;
          if (rsv1 && perMessageDeflate && perMessageDeflate.params[perMessageDeflate._isServer ? "server_no_context_takeover" : "client_no_context_takeover"]) {
            rsv1 = byteLength >= perMessageDeflate._threshold;
          }
          this._compress = rsv1;
        } else {
          rsv1 = false;
          opcode = 0;
        }
        if (options.fin) this._firstFragment = true;
        const opts = {
          [kByteLength]: byteLength,
          fin: options.fin,
          generateMask: this._generateMask,
          mask: options.mask,
          maskBuffer: this._maskBuffer,
          opcode,
          readOnly,
          rsv1
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, this._compress, opts, cb]);
          } else {
            this.getBlobData(data, this._compress, opts, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, this._compress, opts, cb]);
        } else {
          this.dispatch(data, this._compress, opts, cb);
        }
      }
      /**
       * Gets the contents of a blob as binary data.
       *
       * @param {Blob} blob The blob
       * @param {Boolean} [compress=false] Specifies whether or not to compress
       *     the data
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @param {Function} [cb] Callback
       * @private
       */
      getBlobData(blob, compress, options, cb) {
        this._bufferedBytes += options[kByteLength];
        this._state = GET_BLOB_DATA;
        blob.arrayBuffer().then((arrayBuffer) => {
          if (this._socket.destroyed) {
            const err = new Error(
              "The socket was closed while the blob was being read"
            );
            process.nextTick(callCallbacks, this, err, cb);
            return;
          }
          this._bufferedBytes -= options[kByteLength];
          const data = toBuffer(arrayBuffer);
          if (!compress) {
            this._state = DEFAULT;
            this.sendFrame(_Sender.frame(data, options), cb);
            this.dequeue();
          } else {
            this.dispatch(data, compress, options, cb);
          }
        }).catch((err) => {
          process.nextTick(onError, this, err, cb);
        });
      }
      /**
       * Dispatches a message.
       *
       * @param {(Buffer|String)} data The message to send
       * @param {Boolean} [compress=false] Specifies whether or not to compress
       *     `data`
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @param {Function} [cb] Callback
       * @private
       */
      dispatch(data, compress, options, cb) {
        if (!compress) {
          this.sendFrame(_Sender.frame(data, options), cb);
          return;
        }
        const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
        this._bufferedBytes += options[kByteLength];
        this._state = DEFLATING;
        perMessageDeflate.compress(data, options.fin, (_, buf) => {
          if (this._socket.destroyed) {
            const err = new Error(
              "The socket was closed while data was being compressed"
            );
            callCallbacks(this, err, cb);
            return;
          }
          this._bufferedBytes -= options[kByteLength];
          this._state = DEFAULT;
          options.readOnly = false;
          this.sendFrame(_Sender.frame(buf, options), cb);
          this.dequeue();
        });
      }
      /**
       * Executes queued send operations.
       *
       * @private
       */
      dequeue() {
        while (this._state === DEFAULT && this._queue.length) {
          const params = this._queue.shift();
          this._bufferedBytes -= params[3][kByteLength];
          Reflect.apply(params[0], this, params.slice(1));
        }
      }
      /**
       * Enqueues a send operation.
       *
       * @param {Array} params Send operation parameters.
       * @private
       */
      enqueue(params) {
        this._bufferedBytes += params[3][kByteLength];
        this._queue.push(params);
      }
      /**
       * Sends a frame.
       *
       * @param {(Buffer | String)[]} list The frame to send
       * @param {Function} [cb] Callback
       * @private
       */
      sendFrame(list, cb) {
        if (list.length === 2) {
          this._socket.cork();
          this._socket.write(list[0]);
          this._socket.write(list[1], cb);
          this._socket.uncork();
        } else {
          this._socket.write(list[0], cb);
        }
      }
    };
    module.exports = Sender;
    function callCallbacks(sender, err, cb) {
      if (typeof cb === "function") cb(err);
      for (let i = 0; i < sender._queue.length; i++) {
        const params = sender._queue[i];
        const callback = params[params.length - 1];
        if (typeof callback === "function") callback(err);
      }
    }
    function onError(sender, err, cb) {
      callCallbacks(sender, err, cb);
      sender.onerror(err);
    }
  }
});

// node_modules/ws/lib/event-target.js
var require_event_target = __commonJS({
  "node_modules/ws/lib/event-target.js"(exports, module) {
    "use strict";
    var { kForOnEventAttribute, kListener } = require_constants();
    var kCode = Symbol("kCode");
    var kData = Symbol("kData");
    var kError = Symbol("kError");
    var kMessage = Symbol("kMessage");
    var kReason = Symbol("kReason");
    var kTarget = Symbol("kTarget");
    var kType = Symbol("kType");
    var kWasClean = Symbol("kWasClean");
    var Event = class {
      /**
       * Create a new `Event`.
       *
       * @param {String} type The name of the event
       * @throws {TypeError} If the `type` argument is not specified
       */
      constructor(type) {
        this[kTarget] = null;
        this[kType] = type;
      }
      /**
       * @type {*}
       */
      get target() {
        return this[kTarget];
      }
      /**
       * @type {String}
       */
      get type() {
        return this[kType];
      }
    };
    Object.defineProperty(Event.prototype, "target", { enumerable: true });
    Object.defineProperty(Event.prototype, "type", { enumerable: true });
    var CloseEvent = class extends Event {
      /**
       * Create a new `CloseEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {Number} [options.code=0] The status code explaining why the
       *     connection was closed
       * @param {String} [options.reason=''] A human-readable string explaining why
       *     the connection was closed
       * @param {Boolean} [options.wasClean=false] Indicates whether or not the
       *     connection was cleanly closed
       */
      constructor(type, options = {}) {
        super(type);
        this[kCode] = options.code === void 0 ? 0 : options.code;
        this[kReason] = options.reason === void 0 ? "" : options.reason;
        this[kWasClean] = options.wasClean === void 0 ? false : options.wasClean;
      }
      /**
       * @type {Number}
       */
      get code() {
        return this[kCode];
      }
      /**
       * @type {String}
       */
      get reason() {
        return this[kReason];
      }
      /**
       * @type {Boolean}
       */
      get wasClean() {
        return this[kWasClean];
      }
    };
    Object.defineProperty(CloseEvent.prototype, "code", { enumerable: true });
    Object.defineProperty(CloseEvent.prototype, "reason", { enumerable: true });
    Object.defineProperty(CloseEvent.prototype, "wasClean", { enumerable: true });
    var ErrorEvent = class extends Event {
      /**
       * Create a new `ErrorEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {*} [options.error=null] The error that generated this event
       * @param {String} [options.message=''] The error message
       */
      constructor(type, options = {}) {
        super(type);
        this[kError] = options.error === void 0 ? null : options.error;
        this[kMessage] = options.message === void 0 ? "" : options.message;
      }
      /**
       * @type {*}
       */
      get error() {
        return this[kError];
      }
      /**
       * @type {String}
       */
      get message() {
        return this[kMessage];
      }
    };
    Object.defineProperty(ErrorEvent.prototype, "error", { enumerable: true });
    Object.defineProperty(ErrorEvent.prototype, "message", { enumerable: true });
    var MessageEvent = class extends Event {
      /**
       * Create a new `MessageEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {*} [options.data=null] The message content
       */
      constructor(type, options = {}) {
        super(type);
        this[kData] = options.data === void 0 ? null : options.data;
      }
      /**
       * @type {*}
       */
      get data() {
        return this[kData];
      }
    };
    Object.defineProperty(MessageEvent.prototype, "data", { enumerable: true });
    var EventTarget = {
      /**
       * Register an event listener.
       *
       * @param {String} type A string representing the event type to listen for
       * @param {(Function|Object)} handler The listener to add
       * @param {Object} [options] An options object specifies characteristics about
       *     the event listener
       * @param {Boolean} [options.once=false] A `Boolean` indicating that the
       *     listener should be invoked at most once after being added. If `true`,
       *     the listener would be automatically removed when invoked.
       * @public
       */
      addEventListener(type, handler2, options = {}) {
        for (const listener of this.listeners(type)) {
          if (!options[kForOnEventAttribute] && listener[kListener] === handler2 && !listener[kForOnEventAttribute]) {
            return;
          }
        }
        let wrapper;
        if (type === "message") {
          wrapper = function onMessage(data, isBinary) {
            const event = new MessageEvent("message", {
              data: isBinary ? data : data.toString()
            });
            event[kTarget] = this;
            callListener(handler2, this, event);
          };
        } else if (type === "close") {
          wrapper = function onClose(code, message) {
            const event = new CloseEvent("close", {
              code,
              reason: message.toString(),
              wasClean: this._closeFrameReceived && this._closeFrameSent
            });
            event[kTarget] = this;
            callListener(handler2, this, event);
          };
        } else if (type === "error") {
          wrapper = function onError(error) {
            const event = new ErrorEvent("error", {
              error,
              message: error.message
            });
            event[kTarget] = this;
            callListener(handler2, this, event);
          };
        } else if (type === "open") {
          wrapper = function onOpen() {
            const event = new Event("open");
            event[kTarget] = this;
            callListener(handler2, this, event);
          };
        } else {
          return;
        }
        wrapper[kForOnEventAttribute] = !!options[kForOnEventAttribute];
        wrapper[kListener] = handler2;
        if (options.once) {
          this.once(type, wrapper);
        } else {
          this.on(type, wrapper);
        }
      },
      /**
       * Remove an event listener.
       *
       * @param {String} type A string representing the event type to remove
       * @param {(Function|Object)} handler The listener to remove
       * @public
       */
      removeEventListener(type, handler2) {
        for (const listener of this.listeners(type)) {
          if (listener[kListener] === handler2 && !listener[kForOnEventAttribute]) {
            this.removeListener(type, listener);
            break;
          }
        }
      }
    };
    module.exports = {
      CloseEvent,
      ErrorEvent,
      Event,
      EventTarget,
      MessageEvent
    };
    function callListener(listener, thisArg, event) {
      if (typeof listener === "object" && listener.handleEvent) {
        listener.handleEvent.call(listener, event);
      } else {
        listener.call(thisArg, event);
      }
    }
  }
});

// node_modules/ws/lib/extension.js
var require_extension = __commonJS({
  "node_modules/ws/lib/extension.js"(exports, module) {
    "use strict";
    var { tokenChars } = require_validation();
    function push(dest, name, elem) {
      if (dest[name] === void 0) dest[name] = [elem];
      else dest[name].push(elem);
    }
    function parse(header) {
      const offers = /* @__PURE__ */ Object.create(null);
      let params = /* @__PURE__ */ Object.create(null);
      let mustUnescape = false;
      let isEscaping = false;
      let inQuotes = false;
      let extensionName;
      let paramName;
      let start = -1;
      let code = -1;
      let end = -1;
      let i = 0;
      for (; i < header.length; i++) {
        code = header.charCodeAt(i);
        if (extensionName === void 0) {
          if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (i !== 0 && (code === 32 || code === 9)) {
            if (end === -1 && start !== -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            const name = header.slice(start, end);
            if (code === 44) {
              push(offers, name, params);
              params = /* @__PURE__ */ Object.create(null);
            } else {
              extensionName = name;
            }
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        } else if (paramName === void 0) {
          if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (code === 32 || code === 9) {
            if (end === -1 && start !== -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            push(params, header.slice(start, end), true);
            if (code === 44) {
              push(offers, extensionName, params);
              params = /* @__PURE__ */ Object.create(null);
              extensionName = void 0;
            }
            start = end = -1;
          } else if (code === 61 && start !== -1 && end === -1) {
            paramName = header.slice(start, i);
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        } else {
          if (isEscaping) {
            if (tokenChars[code] !== 1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (start === -1) start = i;
            else if (!mustUnescape) mustUnescape = true;
            isEscaping = false;
          } else if (inQuotes) {
            if (tokenChars[code] === 1) {
              if (start === -1) start = i;
            } else if (code === 34 && start !== -1) {
              inQuotes = false;
              end = i;
            } else if (code === 92) {
              isEscaping = true;
            } else {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
          } else if (code === 34 && header.charCodeAt(i - 1) === 61) {
            inQuotes = true;
          } else if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (start !== -1 && (code === 32 || code === 9)) {
            if (end === -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            let value = header.slice(start, end);
            if (mustUnescape) {
              value = value.replace(/\\/g, "");
              mustUnescape = false;
            }
            push(params, paramName, value);
            if (code === 44) {
              push(offers, extensionName, params);
              params = /* @__PURE__ */ Object.create(null);
              extensionName = void 0;
            }
            paramName = void 0;
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        }
      }
      if (start === -1 || inQuotes || code === 32 || code === 9) {
        throw new SyntaxError("Unexpected end of input");
      }
      if (end === -1) end = i;
      const token = header.slice(start, end);
      if (extensionName === void 0) {
        push(offers, token, params);
      } else {
        if (paramName === void 0) {
          push(params, token, true);
        } else if (mustUnescape) {
          push(params, paramName, token.replace(/\\/g, ""));
        } else {
          push(params, paramName, token);
        }
        push(offers, extensionName, params);
      }
      return offers;
    }
    function format(extensions) {
      return Object.keys(extensions).map((extension) => {
        let configurations = extensions[extension];
        if (!Array.isArray(configurations)) configurations = [configurations];
        return configurations.map((params) => {
          return [extension].concat(
            Object.keys(params).map((k) => {
              let values = params[k];
              if (!Array.isArray(values)) values = [values];
              return values.map((v) => v === true ? k : `${k}=${v}`).join("; ");
            })
          ).join("; ");
        }).join(", ");
      }).join(", ");
    }
    module.exports = { format, parse };
  }
});

// node_modules/ws/lib/websocket.js
var require_websocket = __commonJS({
  "node_modules/ws/lib/websocket.js"(exports, module) {
    "use strict";
    var EventEmitter = __require("events");
    var https = __require("https");
    var http = __require("http");
    var net = __require("net");
    var querystring = __require("querystring");
    var tls = __require("tls");
    var { randomBytes, createHash } = __require("crypto");
    var { Duplex, Readable } = __require("stream");
    var { URL: URL2 } = __require("url");
    var PerMessageDeflate = require_permessage_deflate();
    var Receiver = require_receiver();
    var Sender = require_sender();
    var { isBlob } = require_validation();
    var {
      BINARY_TYPES,
      CLOSE_TIMEOUT,
      EMPTY_BUFFER,
      GUID,
      kForOnEventAttribute,
      kListener,
      kStatusCode,
      kWebSocket,
      NOOP
    } = require_constants();
    var {
      EventTarget: { addEventListener, removeEventListener }
    } = require_event_target();
    var { format, parse } = require_extension();
    var { toBuffer } = require_buffer_util();
    var kAborted = Symbol("kAborted");
    var protocolVersions = [8, 13];
    var readyStates = ["CONNECTING", "OPEN", "CLOSING", "CLOSED"];
    var subprotocolRegex = /^[!#$%&'*+\-.0-9A-Z^_`|a-z~]+$/;
    var WebSocket = class _WebSocket extends EventEmitter {
      /**
       * Create a new `WebSocket`.
       *
       * @param {(String|URL)} address The URL to which to connect
       * @param {(String|String[])} [protocols] The subprotocols
       * @param {Object} [options] Connection options
       */
      constructor(address, protocols, options) {
        super();
        this._binaryType = BINARY_TYPES[0];
        this._closeCode = 1006;
        this._closeFrameReceived = false;
        this._closeFrameSent = false;
        this._closeMessage = EMPTY_BUFFER;
        this._closeTimer = null;
        this._errorEmitted = false;
        this._extensions = {};
        this._paused = false;
        this._protocol = "";
        this._readyState = _WebSocket.CONNECTING;
        this._receiver = null;
        this._sender = null;
        this._socket = null;
        if (address !== null) {
          this._bufferedAmount = 0;
          this._isServer = false;
          this._redirects = 0;
          if (protocols === void 0) {
            if (!options || options.protocols === void 0) {
              protocols = [];
            } else if (Array.isArray(options.protocols)) {
              protocols = options.protocols;
            } else {
              protocols = [options.protocols];
            }
          } else if (!Array.isArray(protocols)) {
            if (typeof protocols === "object" && protocols !== null) {
              options = protocols;
              if (options.protocols === void 0) {
                protocols = [];
              } else if (Array.isArray(options.protocols)) {
                protocols = options.protocols;
              } else {
                protocols = [options.protocols];
              }
            } else {
              protocols = [protocols];
            }
          }
          options = initAsClient(this, address, protocols, options);
        } else {
          this._isServer = true;
        }
        if (options.autoPong) {
          this._autoPong = true;
          this._autoPongComplete = () => autoPongComplete(this);
          this._pendingAutoPongs = 0;
          this._maxPendingAutoPongs = options.maxPendingAutoPongs | 0;
        }
        this._closeTimeout = options.closeTimeout;
      }
      /**
       * For historical reasons, the custom "nodebuffer" type is used by the default
       * instead of "blob".
       *
       * @type {String}
       */
      get binaryType() {
        return this._binaryType;
      }
      set binaryType(type) {
        if (!BINARY_TYPES.includes(type)) return;
        this._binaryType = type;
        if (this._receiver) this._receiver._binaryType = type;
      }
      /**
       * @type {Number}
       */
      get bufferedAmount() {
        if (!this._socket) return this._bufferedAmount;
        return this._socket._writableState.length + this._sender._bufferedBytes;
      }
      /**
       * @type {String}
       */
      get extensions() {
        return Object.keys(this._extensions).join();
      }
      /**
       * @type {Boolean}
       */
      get isPaused() {
        return this._paused;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onclose() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onerror() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onopen() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onmessage() {
        return null;
      }
      /**
       * @type {String}
       */
      get protocol() {
        return this._protocol;
      }
      /**
       * @type {Number}
       */
      get readyState() {
        return this._readyState;
      }
      /**
       * @type {String}
       */
      get url() {
        return this._url;
      }
      /**
       * Set up the socket and the internal resources.
       *
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Object} options Options object
       * @param {Boolean} [options.allowSynchronousEvents=false] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Number} [options.maxBufferedChunks=0] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=0] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=0] The maximum allowed message size
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       * @private
       */
      setSocket(socket, head, options) {
        const receiver = new Receiver({
          allowSynchronousEvents: options.allowSynchronousEvents,
          binaryType: this.binaryType,
          extensions: this._extensions,
          isServer: this._isServer,
          maxBufferedChunks: options.maxBufferedChunks,
          maxFragments: options.maxFragments,
          maxPayload: options.maxPayload,
          skipUTF8Validation: options.skipUTF8Validation
        });
        const sender = new Sender(socket, this._extensions, options.generateMask);
        this._receiver = receiver;
        this._sender = sender;
        this._socket = socket;
        receiver[kWebSocket] = this;
        sender[kWebSocket] = this;
        socket[kWebSocket] = this;
        receiver.on("conclude", receiverOnConclude);
        receiver.on("drain", receiverOnDrain);
        receiver.on("error", receiverOnError);
        receiver.on("message", receiverOnMessage);
        receiver.on("ping", receiverOnPing);
        receiver.on("pong", receiverOnPong);
        sender.onerror = senderOnError;
        if (socket.setTimeout) socket.setTimeout(0);
        if (socket.setNoDelay) socket.setNoDelay();
        if (head.length > 0) socket.unshift(head);
        socket.on("close", socketOnClose);
        socket.on("data", socketOnData);
        socket.on("end", socketOnEnd);
        socket.on("error", socketOnError);
        this._readyState = _WebSocket.OPEN;
        this.emit("open");
      }
      /**
       * Emit the `'close'` event.
       *
       * @private
       */
      emitClose() {
        if (!this._socket) {
          this._readyState = _WebSocket.CLOSED;
          this.emit("close", this._closeCode, this._closeMessage);
          return;
        }
        if (this._extensions[PerMessageDeflate.extensionName]) {
          this._extensions[PerMessageDeflate.extensionName].cleanup();
        }
        this._receiver.removeAllListeners();
        this._readyState = _WebSocket.CLOSED;
        this.emit("close", this._closeCode, this._closeMessage);
      }
      /**
       * Start a closing handshake.
       *
       *          +----------+   +-----------+   +----------+
       *     - - -|ws.close()|-->|close frame|-->|ws.close()|- - -
       *    |     +----------+   +-----------+   +----------+     |
       *          +----------+   +-----------+         |
       * CLOSING  |ws.close()|<--|close frame|<--+-----+       CLOSING
       *          +----------+   +-----------+   |
       *    |           |                        |   +---+        |
       *                +------------------------+-->|fin| - - - -
       *    |         +---+                      |   +---+
       *     - - - - -|fin|<---------------------+
       *              +---+
       *
       * @param {Number} [code] Status code explaining why the connection is closing
       * @param {(String|Buffer)} [data] The reason why the connection is
       *     closing
       * @public
       */
      close(code, data) {
        if (this.readyState === _WebSocket.CLOSED) return;
        if (this.readyState === _WebSocket.CONNECTING) {
          const msg = "WebSocket was closed before the connection was established";
          abortHandshake(this, this._req, msg);
          return;
        }
        if (this.readyState === _WebSocket.CLOSING) {
          if (this._closeFrameSent && (this._closeFrameReceived || this._receiver._writableState.errorEmitted)) {
            this._socket.end();
          }
          return;
        }
        this._sender.close(code, data, !this._isServer, (err) => {
          if (err) return;
          this._closeFrameSent = true;
          if (this._closeFrameReceived || this._receiver._writableState.errorEmitted) {
            this._socket.end();
          }
        });
        this._readyState = _WebSocket.CLOSING;
        setCloseTimer(this);
      }
      /**
       * Pause the socket.
       *
       * @public
       */
      pause() {
        if (this.readyState === _WebSocket.CONNECTING || this.readyState === _WebSocket.CLOSED) {
          return;
        }
        this._paused = true;
        this._socket.pause();
      }
      /**
       * Send a ping.
       *
       * @param {*} [data] The data to send
       * @param {Boolean} [mask] Indicates whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when the ping is sent
       * @public
       */
      ping(data, mask, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof data === "function") {
          cb = data;
          data = mask = void 0;
        } else if (typeof mask === "function") {
          cb = mask;
          mask = void 0;
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        if (mask === void 0) mask = !this._isServer;
        this._sender.ping(data || EMPTY_BUFFER, mask, cb);
      }
      /**
       * Send a pong.
       *
       * @param {*} [data] The data to send
       * @param {Boolean} [mask] Indicates whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when the pong is sent
       * @public
       */
      pong(data, mask, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof data === "function") {
          cb = data;
          data = mask = void 0;
        } else if (typeof mask === "function") {
          cb = mask;
          mask = void 0;
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        if (mask === void 0) mask = !this._isServer;
        this._sender.pong(data || EMPTY_BUFFER, mask, cb);
      }
      /**
       * Resume the socket.
       *
       * @public
       */
      resume() {
        if (this.readyState === _WebSocket.CONNECTING || this.readyState === _WebSocket.CLOSED) {
          return;
        }
        this._paused = false;
        if (!this._receiver._writableState.needDrain) this._socket.resume();
      }
      /**
       * Send a data message.
       *
       * @param {*} data The message to send
       * @param {Object} [options] Options object
       * @param {Boolean} [options.binary] Specifies whether `data` is binary or
       *     text
       * @param {Boolean} [options.compress] Specifies whether or not to compress
       *     `data`
       * @param {Boolean} [options.fin=true] Specifies whether the fragment is the
       *     last one
       * @param {Boolean} [options.mask] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when data is written out
       * @public
       */
      send(data, options, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof options === "function") {
          cb = options;
          options = {};
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        const opts = {
          binary: typeof data !== "string",
          mask: !this._isServer,
          compress: true,
          fin: true,
          ...options
        };
        if (!this._extensions[PerMessageDeflate.extensionName]) {
          opts.compress = false;
        }
        this._sender.send(data || EMPTY_BUFFER, opts, cb);
      }
      /**
       * Forcibly close the connection.
       *
       * @public
       */
      terminate() {
        if (this.readyState === _WebSocket.CLOSED) return;
        if (this.readyState === _WebSocket.CONNECTING) {
          const msg = "WebSocket was closed before the connection was established";
          abortHandshake(this, this._req, msg);
          return;
        }
        if (this._socket) {
          this._readyState = _WebSocket.CLOSING;
          this._socket.destroy();
        }
      }
    };
    Object.defineProperty(WebSocket, "CONNECTING", {
      enumerable: true,
      value: readyStates.indexOf("CONNECTING")
    });
    Object.defineProperty(WebSocket.prototype, "CONNECTING", {
      enumerable: true,
      value: readyStates.indexOf("CONNECTING")
    });
    Object.defineProperty(WebSocket, "OPEN", {
      enumerable: true,
      value: readyStates.indexOf("OPEN")
    });
    Object.defineProperty(WebSocket.prototype, "OPEN", {
      enumerable: true,
      value: readyStates.indexOf("OPEN")
    });
    Object.defineProperty(WebSocket, "CLOSING", {
      enumerable: true,
      value: readyStates.indexOf("CLOSING")
    });
    Object.defineProperty(WebSocket.prototype, "CLOSING", {
      enumerable: true,
      value: readyStates.indexOf("CLOSING")
    });
    Object.defineProperty(WebSocket, "CLOSED", {
      enumerable: true,
      value: readyStates.indexOf("CLOSED")
    });
    Object.defineProperty(WebSocket.prototype, "CLOSED", {
      enumerable: true,
      value: readyStates.indexOf("CLOSED")
    });
    [
      "binaryType",
      "bufferedAmount",
      "extensions",
      "isPaused",
      "protocol",
      "readyState",
      "url"
    ].forEach((property) => {
      Object.defineProperty(WebSocket.prototype, property, { enumerable: true });
    });
    ["open", "error", "close", "message"].forEach((method) => {
      Object.defineProperty(WebSocket.prototype, `on${method}`, {
        enumerable: true,
        get() {
          for (const listener of this.listeners(method)) {
            if (listener[kForOnEventAttribute]) return listener[kListener];
          }
          return null;
        },
        set(handler2) {
          for (const listener of this.listeners(method)) {
            if (listener[kForOnEventAttribute]) {
              this.removeListener(method, listener);
              break;
            }
          }
          if (typeof handler2 !== "function") return;
          this.addEventListener(method, handler2, {
            [kForOnEventAttribute]: true
          });
        }
      });
    });
    WebSocket.prototype.addEventListener = addEventListener;
    WebSocket.prototype.removeEventListener = removeEventListener;
    module.exports = WebSocket;
    function initAsClient(websocket, address, protocols, options) {
      const opts = {
        allowSynchronousEvents: true,
        autoPong: true,
        closeTimeout: CLOSE_TIMEOUT,
        protocolVersion: protocolVersions[1],
        maxBufferedChunks: 256 * 1024,
        maxFragments: 16 * 1024,
        maxPayload: 100 * 1024 * 1024,
        maxPendingAutoPongs: 60,
        skipUTF8Validation: false,
        perMessageDeflate: true,
        followRedirects: false,
        maxRedirects: 10,
        ...options,
        socketPath: void 0,
        hostname: void 0,
        protocol: void 0,
        protocols: void 0,
        timeout: void 0,
        method: "GET",
        host: void 0,
        path: void 0,
        port: void 0
      };
      if (!protocolVersions.includes(opts.protocolVersion)) {
        throw new RangeError(
          `Unsupported protocol version: ${opts.protocolVersion} (supported versions: ${protocolVersions.join(", ")})`
        );
      }
      let parsedUrl;
      if (address instanceof URL2) {
        parsedUrl = address;
      } else {
        try {
          parsedUrl = new URL2(address);
        } catch {
          throw new SyntaxError(`Invalid URL: ${address}`);
        }
      }
      if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
        parsedUrl = new URL2(parsedUrl);
        parsedUrl.protocol = parsedUrl.protocol === "http:" ? "ws:" : "wss:";
      }
      websocket._url = parsedUrl.href;
      const isSecure = parsedUrl.protocol === "wss:";
      const isIpcUrl = parsedUrl.protocol === "ws+unix:";
      let invalidUrlMessage;
      if (parsedUrl.protocol !== "ws:" && !isSecure && !isIpcUrl) {
        invalidUrlMessage = `The URL's protocol must be one of "ws:", "wss:", "http:", "https:", or "ws+unix:"`;
      } else if (isIpcUrl && !parsedUrl.pathname) {
        invalidUrlMessage = "The URL's pathname is empty";
      } else if (parsedUrl.hash) {
        invalidUrlMessage = "The URL contains a fragment identifier";
      }
      if (invalidUrlMessage) {
        const err = new SyntaxError(invalidUrlMessage);
        if (websocket._redirects === 0) {
          throw err;
        } else {
          emitErrorAndClose(websocket, err);
          return;
        }
      }
      const defaultPort = isSecure ? 443 : 80;
      const key = randomBytes(16).toString("base64");
      const request = isSecure ? https.request : http.request;
      const protocolSet = /* @__PURE__ */ new Set();
      let perMessageDeflate;
      opts.createConnection = opts.createConnection || (isSecure ? tlsConnect : netConnect);
      opts.defaultPort = opts.defaultPort || defaultPort;
      opts.port = parsedUrl.port || defaultPort;
      opts.host = parsedUrl.hostname.startsWith("[") ? parsedUrl.hostname.slice(1, -1) : parsedUrl.hostname;
      opts.headers = {
        ...opts.headers,
        "Sec-WebSocket-Version": opts.protocolVersion,
        "Sec-WebSocket-Key": key,
        Connection: "Upgrade",
        Upgrade: "websocket"
      };
      opts.path = parsedUrl.pathname + parsedUrl.search;
      opts.timeout = opts.handshakeTimeout;
      if (opts.perMessageDeflate) {
        perMessageDeflate = new PerMessageDeflate({
          ...opts.perMessageDeflate,
          isServer: false,
          maxPayload: opts.maxPayload
        });
        opts.headers["Sec-WebSocket-Extensions"] = format({
          [PerMessageDeflate.extensionName]: perMessageDeflate.offer()
        });
      }
      if (protocols.length) {
        for (const protocol of protocols) {
          if (typeof protocol !== "string" || !subprotocolRegex.test(protocol) || protocolSet.has(protocol)) {
            throw new SyntaxError(
              "An invalid or duplicated subprotocol was specified"
            );
          }
          protocolSet.add(protocol);
        }
        opts.headers["Sec-WebSocket-Protocol"] = protocols.join(",");
      }
      if (opts.origin) {
        if (opts.protocolVersion < 13) {
          opts.headers["Sec-WebSocket-Origin"] = opts.origin;
        } else {
          opts.headers.Origin = opts.origin;
        }
      }
      if (parsedUrl.username || parsedUrl.password) {
        const username = querystring.unescape(parsedUrl.username);
        const password = querystring.unescape(parsedUrl.password);
        opts.auth = `${username}:${password}`;
      }
      if (isIpcUrl) {
        const i = opts.path.indexOf(":");
        if (i === -1) {
          opts.socketPath = opts.path;
          opts.path = "";
        } else {
          opts.socketPath = opts.path.slice(0, i);
          opts.path = opts.path.slice(i + 1);
        }
      }
      let req;
      if (opts.followRedirects) {
        if (websocket._redirects === 0) {
          websocket._originalIpc = isIpcUrl;
          websocket._originalSecure = isSecure;
          websocket._originalHostOrSocketPath = isIpcUrl ? opts.socketPath : parsedUrl.host;
          const headers = options && options.headers;
          options = { ...options, headers: {} };
          if (headers) {
            for (const [key2, value] of Object.entries(headers)) {
              options.headers[key2.toLowerCase()] = value;
            }
          }
        } else if (websocket.listenerCount("redirect") === 0) {
          const isSameHost = isIpcUrl ? websocket._originalIpc ? opts.socketPath === websocket._originalHostOrSocketPath : false : websocket._originalIpc ? false : parsedUrl.host === websocket._originalHostOrSocketPath;
          if (!isSameHost || websocket._originalSecure && !isSecure) {
            delete opts.headers.authorization;
            delete opts.headers.cookie;
            if (!isSameHost) delete opts.headers.host;
            opts.auth = void 0;
          }
        }
        if (opts.auth && !options.headers.authorization) {
          options.headers.authorization = "Basic " + Buffer.from(opts.auth).toString("base64");
        }
        try {
          req = websocket._req = request(opts);
        } catch (err) {
          if (websocket._redirects === 0) throw err;
          emitErrorAndClose(websocket, err);
          return;
        }
        if (websocket._redirects) {
          websocket.emit("redirect", websocket.url, req);
        }
      } else {
        req = websocket._req = request(opts);
      }
      if (opts.timeout) {
        req.on("timeout", () => {
          abortHandshake(websocket, req, "Opening handshake has timed out");
        });
      }
      req.on("error", (err) => {
        if (req === null || req[kAborted]) return;
        req = websocket._req = null;
        emitErrorAndClose(websocket, err);
      });
      req.on("information", (info) => {
        if (req[kAborted]) return;
        abortHandshake(
          websocket,
          req,
          `Unexpected server response: ${info.statusCode}`
        );
      });
      req.on("response", (res) => {
        if (req[kAborted]) return;
        const location = res.headers.location;
        const statusCode = res.statusCode;
        if (location && opts.followRedirects && statusCode >= 300 && statusCode < 400) {
          if (++websocket._redirects > opts.maxRedirects) {
            abortHandshake(websocket, req, "Maximum redirects exceeded");
            return;
          }
          req.abort();
          let addr;
          try {
            addr = new URL2(location, address);
          } catch (e) {
            const err = new SyntaxError(`Invalid URL: ${location}`);
            emitErrorAndClose(websocket, err);
            return;
          }
          initAsClient(websocket, addr, protocols, options);
        } else if (!websocket.emit("unexpected-response", req, res)) {
          abortHandshake(
            websocket,
            req,
            `Unexpected server response: ${res.statusCode}`
          );
        }
      });
      req.on("upgrade", (res, socket, head) => {
        if (req[kAborted]) return;
        websocket.emit("upgrade", res);
        if (websocket.readyState !== WebSocket.CONNECTING) return;
        req = websocket._req = null;
        const upgrade = res.headers.upgrade;
        if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
          abortHandshake(websocket, socket, "Invalid Upgrade header");
          return;
        }
        const digest = createHash("sha1").update(key + GUID).digest("base64");
        if (res.headers["sec-websocket-accept"] !== digest) {
          abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Accept header");
          return;
        }
        const serverProt = res.headers["sec-websocket-protocol"];
        let protError;
        if (serverProt !== void 0) {
          if (!protocolSet.size) {
            protError = "Server sent a subprotocol but none was requested";
          } else if (!protocolSet.has(serverProt)) {
            protError = "Server sent an invalid subprotocol";
          }
        } else if (protocolSet.size) {
          protError = "Server sent no subprotocol";
        }
        if (protError) {
          abortHandshake(websocket, socket, protError);
          return;
        }
        if (serverProt) websocket._protocol = serverProt;
        const secWebSocketExtensions = res.headers["sec-websocket-extensions"];
        if (secWebSocketExtensions !== void 0) {
          if (!perMessageDeflate) {
            const message = "Server sent a Sec-WebSocket-Extensions header but no extension was requested";
            abortHandshake(websocket, socket, message);
            return;
          }
          let extensions;
          try {
            extensions = parse(secWebSocketExtensions);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Extensions header";
            abortHandshake(websocket, socket, message);
            return;
          }
          const extensionNames = Object.keys(extensions);
          if (extensionNames.length !== 1 || extensionNames[0] !== PerMessageDeflate.extensionName) {
            const message = "Server indicated an extension that was not requested";
            abortHandshake(websocket, socket, message);
            return;
          }
          try {
            perMessageDeflate.accept(extensions[PerMessageDeflate.extensionName]);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Extensions header";
            abortHandshake(websocket, socket, message);
            return;
          }
          websocket._extensions[PerMessageDeflate.extensionName] = perMessageDeflate;
        }
        websocket.setSocket(socket, head, {
          allowSynchronousEvents: opts.allowSynchronousEvents,
          generateMask: opts.generateMask,
          maxBufferedChunks: opts.maxBufferedChunks,
          maxFragments: opts.maxFragments,
          maxPayload: opts.maxPayload,
          skipUTF8Validation: opts.skipUTF8Validation
        });
      });
      if (opts.finishRequest) {
        opts.finishRequest(req, websocket);
      } else {
        req.end();
      }
      return opts;
    }
    function emitErrorAndClose(websocket, err) {
      websocket._readyState = WebSocket.CLOSING;
      websocket._errorEmitted = true;
      websocket.emit("error", err);
      websocket.emitClose();
    }
    function netConnect(options) {
      options.path = options.socketPath;
      return net.connect(options);
    }
    function tlsConnect(options) {
      options.path = void 0;
      if (!options.servername && options.servername !== "") {
        options.servername = net.isIP(options.host) ? "" : options.host;
      }
      return tls.connect(options);
    }
    function abortHandshake(websocket, stream, message) {
      websocket._readyState = WebSocket.CLOSING;
      const err = new Error(message);
      Error.captureStackTrace(err, abortHandshake);
      if (stream.setHeader) {
        stream[kAborted] = true;
        stream.abort();
        if (stream.socket && !stream.socket.destroyed) {
          stream.socket.destroy();
        }
        process.nextTick(emitErrorAndClose, websocket, err);
      } else {
        stream.destroy(err);
        stream.once("error", websocket.emit.bind(websocket, "error"));
        stream.once("close", websocket.emitClose.bind(websocket));
      }
    }
    function sendAfterClose(websocket, data, cb) {
      if (data) {
        const length = isBlob(data) ? data.size : toBuffer(data).length;
        if (websocket._socket) websocket._sender._bufferedBytes += length;
        else websocket._bufferedAmount += length;
      }
      if (cb) {
        const err = new Error(
          `WebSocket is not open: readyState ${websocket.readyState} (${readyStates[websocket.readyState]})`
        );
        process.nextTick(cb, err);
      }
    }
    function receiverOnConclude(code, reason) {
      const websocket = this[kWebSocket];
      websocket._closeFrameReceived = true;
      websocket._closeCode = code;
      if (reason.length === 0) {
        websocket._closeMessage = EMPTY_BUFFER;
      } else {
        websocket._closeMessage = Buffer.allocUnsafeSlow(reason.length);
        websocket._closeMessage.set(reason);
      }
      if (websocket._socket[kWebSocket] === void 0) return;
      websocket._socket.removeListener("data", socketOnData);
      process.nextTick(resume, websocket._socket);
      if (code === 1005) websocket.close();
      else websocket.close(code, reason);
    }
    function receiverOnDrain() {
      const websocket = this[kWebSocket];
      if (!websocket.isPaused) websocket._socket.resume();
    }
    function receiverOnError(err) {
      const websocket = this[kWebSocket];
      if (websocket._socket[kWebSocket] !== void 0) {
        websocket._socket.removeListener("data", socketOnData);
        process.nextTick(resume, websocket._socket);
        websocket.close(err[kStatusCode]);
      }
      if (!websocket._errorEmitted) {
        websocket._errorEmitted = true;
        websocket.emit("error", err);
      }
    }
    function receiverOnFinish() {
      this[kWebSocket].emitClose();
    }
    function receiverOnMessage(data, isBinary) {
      this[kWebSocket].emit("message", data, isBinary);
    }
    function receiverOnPing(data) {
      const websocket = this[kWebSocket];
      if (websocket._autoPong && websocket.readyState === WebSocket.OPEN) {
        if (websocket._maxPendingAutoPongs > 0 && websocket._pendingAutoPongs >= websocket._maxPendingAutoPongs) {
          websocket.terminate();
        } else {
          websocket._pendingAutoPongs++;
          websocket.pong(data, !this._isServer, websocket._autoPongComplete);
        }
      }
      websocket.emit("ping", data);
    }
    function autoPongComplete(websocket) {
      websocket._pendingAutoPongs--;
    }
    function receiverOnPong(data) {
      this[kWebSocket].emit("pong", data);
    }
    function resume(stream) {
      stream.resume();
    }
    function senderOnError(err) {
      const websocket = this[kWebSocket];
      if (websocket.readyState === WebSocket.CLOSED) return;
      if (websocket.readyState === WebSocket.OPEN) {
        websocket._readyState = WebSocket.CLOSING;
        setCloseTimer(websocket);
      }
      this._socket.end();
      if (!websocket._errorEmitted) {
        websocket._errorEmitted = true;
        websocket.emit("error", err);
      }
    }
    function setCloseTimer(websocket) {
      websocket._closeTimer = setTimeout(
        websocket._socket.destroy.bind(websocket._socket),
        websocket._closeTimeout
      );
    }
    function socketOnClose() {
      const websocket = this[kWebSocket];
      this.removeListener("close", socketOnClose);
      this.removeListener("data", socketOnData);
      this.removeListener("end", socketOnEnd);
      websocket._readyState = WebSocket.CLOSING;
      if (!this._readableState.endEmitted && !websocket._closeFrameReceived && !websocket._receiver._writableState.errorEmitted && this._readableState.length !== 0) {
        const chunk = this.read(this._readableState.length);
        websocket._receiver.write(chunk);
      }
      websocket._receiver.end();
      this[kWebSocket] = void 0;
      clearTimeout(websocket._closeTimer);
      if (websocket._receiver._writableState.finished || websocket._receiver._writableState.errorEmitted) {
        websocket.emitClose();
      } else {
        websocket._receiver.on("error", receiverOnFinish);
        websocket._receiver.on("finish", receiverOnFinish);
      }
    }
    function socketOnData(chunk) {
      if (!this[kWebSocket]._receiver.write(chunk)) {
        this.pause();
      }
    }
    function socketOnEnd() {
      const websocket = this[kWebSocket];
      websocket._readyState = WebSocket.CLOSING;
      websocket._receiver.end();
      this.end();
    }
    function socketOnError() {
      const websocket = this[kWebSocket];
      this.removeListener("error", socketOnError);
      this.on("error", NOOP);
      if (websocket) {
        websocket._readyState = WebSocket.CLOSING;
        this.destroy();
      }
    }
  }
});

// node_modules/ws/lib/stream.js
var require_stream = __commonJS({
  "node_modules/ws/lib/stream.js"(exports, module) {
    "use strict";
    var WebSocket = require_websocket();
    var { Duplex } = __require("stream");
    function emitClose(stream) {
      stream.emit("close");
    }
    function duplexOnEnd() {
      if (!this.destroyed && this._writableState.finished) {
        this.destroy();
      }
    }
    function duplexOnError(err) {
      this.removeListener("error", duplexOnError);
      this.destroy();
      if (this.listenerCount("error") === 0) {
        this.emit("error", err);
      }
    }
    function createWebSocketStream(ws, options) {
      let terminateOnDestroy = true;
      const duplex = new Duplex({
        ...options,
        autoDestroy: false,
        emitClose: false,
        objectMode: false,
        writableObjectMode: false
      });
      ws.on("message", function message(msg, isBinary) {
        const data = !isBinary && duplex._readableState.objectMode ? msg.toString() : msg;
        if (!duplex.push(data)) ws.pause();
      });
      ws.once("error", function error(err) {
        if (duplex.destroyed) return;
        terminateOnDestroy = false;
        duplex.destroy(err);
      });
      ws.once("close", function close() {
        if (duplex.destroyed) return;
        duplex.push(null);
      });
      duplex._destroy = function(err, callback) {
        if (ws.readyState === ws.CLOSED) {
          callback(err);
          process.nextTick(emitClose, duplex);
          return;
        }
        let called = false;
        ws.once("error", function error(err2) {
          called = true;
          callback(err2);
        });
        ws.once("close", function close() {
          if (!called) callback(err);
          process.nextTick(emitClose, duplex);
        });
        if (terminateOnDestroy) ws.terminate();
      };
      duplex._final = function(callback) {
        if (ws.readyState === ws.CONNECTING) {
          ws.once("open", function open() {
            duplex._final(callback);
          });
          return;
        }
        if (ws._socket === null) return;
        if (ws._socket._writableState.finished) {
          callback();
          if (duplex._readableState.endEmitted) duplex.destroy();
        } else {
          ws._socket.once("finish", function finish() {
            callback();
          });
          ws.close();
        }
      };
      duplex._read = function() {
        if (ws.isPaused) ws.resume();
      };
      duplex._write = function(chunk, encoding, callback) {
        if (ws.readyState === ws.CONNECTING) {
          ws.once("open", function open() {
            duplex._write(chunk, encoding, callback);
          });
          return;
        }
        ws.send(chunk, callback);
      };
      duplex.on("end", duplexOnEnd);
      duplex.on("error", duplexOnError);
      return duplex;
    }
    module.exports = createWebSocketStream;
  }
});

// node_modules/ws/lib/subprotocol.js
var require_subprotocol = __commonJS({
  "node_modules/ws/lib/subprotocol.js"(exports, module) {
    "use strict";
    var { tokenChars } = require_validation();
    function parse(header) {
      const protocols = /* @__PURE__ */ new Set();
      let start = -1;
      let end = -1;
      let i = 0;
      for (i; i < header.length; i++) {
        const code = header.charCodeAt(i);
        if (end === -1 && tokenChars[code] === 1) {
          if (start === -1) start = i;
        } else if (i !== 0 && (code === 32 || code === 9)) {
          if (end === -1 && start !== -1) end = i;
        } else if (code === 44) {
          if (start === -1) {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
          if (end === -1) end = i;
          const protocol2 = header.slice(start, end);
          if (protocols.has(protocol2)) {
            throw new SyntaxError(`The "${protocol2}" subprotocol is duplicated`);
          }
          protocols.add(protocol2);
          start = end = -1;
        } else {
          throw new SyntaxError(`Unexpected character at index ${i}`);
        }
      }
      if (start === -1 || end !== -1) {
        throw new SyntaxError("Unexpected end of input");
      }
      const protocol = header.slice(start, i);
      if (protocols.has(protocol)) {
        throw new SyntaxError(`The "${protocol}" subprotocol is duplicated`);
      }
      protocols.add(protocol);
      return protocols;
    }
    module.exports = { parse };
  }
});

// node_modules/ws/lib/websocket-server.js
var require_websocket_server = __commonJS({
  "node_modules/ws/lib/websocket-server.js"(exports, module) {
    "use strict";
    var EventEmitter = __require("events");
    var http = __require("http");
    var { Duplex } = __require("stream");
    var { createHash } = __require("crypto");
    var extension = require_extension();
    var PerMessageDeflate = require_permessage_deflate();
    var subprotocol = require_subprotocol();
    var WebSocket = require_websocket();
    var { CLOSE_TIMEOUT, GUID, kWebSocket } = require_constants();
    var keyRegex = /^[+/0-9A-Za-z]{22}==$/;
    var RUNNING = 0;
    var CLOSING = 1;
    var CLOSED = 2;
    var WebSocketServer = class extends EventEmitter {
      /**
       * Create a `WebSocketServer` instance.
       *
       * @param {Object} options Configuration options
       * @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {Boolean} [options.autoPong=true] Specifies whether or not to
       *     automatically send a pong in response to a ping
       * @param {Number} [options.backlog=511] The maximum length of the queue of
       *     pending connections
       * @param {Boolean} [options.clientTracking=true] Specifies whether or not to
       *     track clients
       * @param {Number} [options.closeTimeout=30000] Duration in milliseconds to
       *     wait for the closing handshake to finish after `websocket.close()` is
       *     called
       * @param {Function} [options.handleProtocols] A hook to handle protocols
       * @param {String} [options.host] The hostname where to bind the server
       * @param {Number} [options.maxBufferedChunks=262144] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=16384] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=104857600] The maximum allowed message
       *     size
       * @param {Number} [options.maxPendingAutoPongs=60] The maximum number of
       *     pending automatic pongs
       * @param {Boolean} [options.noServer=false] Enable no server mode
       * @param {String} [options.path] Accept only connections matching this path
       * @param {(Boolean|Object)} [options.perMessageDeflate=false] Enable/disable
       *     permessage-deflate
       * @param {Number} [options.port] The port where to bind the server
       * @param {(http.Server|https.Server)} [options.server] A pre-created HTTP/S
       *     server to use
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       * @param {Function} [options.verifyClient] A hook to reject connections
       * @param {Function} [options.WebSocket=WebSocket] Specifies the `WebSocket`
       *     class to use. It must be the `WebSocket` class or class that extends it
       * @param {Function} [callback] A listener for the `listening` event
       */
      constructor(options, callback) {
        super();
        options = {
          allowSynchronousEvents: true,
          autoPong: true,
          maxBufferedChunks: 256 * 1024,
          maxFragments: 16 * 1024,
          maxPayload: 100 * 1024 * 1024,
          maxPendingAutoPongs: 60,
          skipUTF8Validation: false,
          perMessageDeflate: false,
          handleProtocols: null,
          clientTracking: true,
          closeTimeout: CLOSE_TIMEOUT,
          verifyClient: null,
          noServer: false,
          backlog: null,
          // use default (511 as implemented in net.js)
          server: null,
          host: null,
          path: null,
          port: null,
          WebSocket,
          ...options
        };
        if (options.port == null && !options.server && !options.noServer || options.port != null && (options.server || options.noServer) || options.server && options.noServer) {
          throw new TypeError(
            'One and only one of the "port", "server", or "noServer" options must be specified'
          );
        }
        if (options.port != null) {
          this._server = http.createServer((req, res) => {
            const body = http.STATUS_CODES[426];
            res.writeHead(426, {
              Connection: "Upgrade",
              "Content-Length": body.length,
              "Content-Type": "text/plain",
              Upgrade: "websocket"
            });
            res.end(body);
          });
          this._server.listen(
            options.port,
            options.host,
            options.backlog,
            callback
          );
        } else if (options.server) {
          this._server = options.server;
        }
        if (this._server) {
          const emitConnection = this.emit.bind(this, "connection");
          this._removeListeners = addListeners(this._server, {
            listening: this.emit.bind(this, "listening"),
            error: this.emit.bind(this, "error"),
            upgrade: (req, socket, head) => {
              this.handleUpgrade(req, socket, head, emitConnection);
            }
          });
        }
        if (options.perMessageDeflate === true) options.perMessageDeflate = {};
        if (options.clientTracking) {
          this.clients = /* @__PURE__ */ new Set();
          this._shouldEmitClose = false;
        }
        this.options = options;
        this._state = RUNNING;
      }
      /**
       * Returns the bound address, the address family name, and port of the server
       * as reported by the operating system if listening on an IP socket.
       * If the server is listening on a pipe or UNIX domain socket, the name is
       * returned as a string.
       *
       * @return {(Object|String|null)} The address of the server
       * @public
       */
      address() {
        if (this.options.noServer) {
          throw new Error('The server is operating in "noServer" mode');
        }
        if (!this._server) return null;
        return this._server.address();
      }
      /**
       * Stop the server from accepting new connections and emit the `'close'` event
       * when all existing connections are closed.
       *
       * @param {Function} [cb] A one-time listener for the `'close'` event
       * @public
       */
      close(cb) {
        if (this._state === CLOSED) {
          if (cb) {
            this.once("close", () => {
              cb(new Error("The server is not running"));
            });
          }
          process.nextTick(emitClose, this);
          return;
        }
        if (cb) this.once("close", cb);
        if (this._state === CLOSING) return;
        this._state = CLOSING;
        if (this.options.noServer || this.options.server) {
          if (this._server) {
            this._removeListeners();
            this._removeListeners = this._server = null;
          }
          if (this.clients) {
            if (!this.clients.size) {
              process.nextTick(emitClose, this);
            } else {
              this._shouldEmitClose = true;
            }
          } else {
            process.nextTick(emitClose, this);
          }
        } else {
          const server = this._server;
          this._removeListeners();
          this._removeListeners = this._server = null;
          server.close(() => {
            emitClose(this);
          });
        }
      }
      /**
       * See if a given request should be handled by this server instance.
       *
       * @param {http.IncomingMessage} req Request object to inspect
       * @return {Boolean} `true` if the request is valid, else `false`
       * @public
       */
      shouldHandle(req) {
        if (this.options.path) {
          const index = req.url.indexOf("?");
          const pathname = index !== -1 ? req.url.slice(0, index) : req.url;
          if (pathname !== this.options.path) return false;
        }
        return true;
      }
      /**
       * Handle a HTTP Upgrade request.
       *
       * @param {http.IncomingMessage} req The request object
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Function} cb Callback
       * @public
       */
      handleUpgrade(req, socket, head, cb) {
        socket.on("error", socketOnError);
        const key = req.headers["sec-websocket-key"];
        const upgrade = req.headers.upgrade;
        const version = req.headers["sec-websocket-version"];
        if (req.method !== "GET") {
          const message = "Invalid HTTP method";
          abortHandshakeOrEmitwsClientError(this, req, socket, 405, message, {
            Allow: "GET"
          });
          return;
        }
        if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
          const message = "Invalid Upgrade header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
          return;
        }
        if (key === void 0 || !keyRegex.test(key)) {
          const message = "Missing or invalid Sec-WebSocket-Key header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
          return;
        }
        if (version !== "13" && version !== "8") {
          const message = "Missing or invalid Sec-WebSocket-Version header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message, {
            "Sec-WebSocket-Version": "13, 8"
          });
          return;
        }
        if (!this.shouldHandle(req)) {
          abortHandshake(socket, 400);
          return;
        }
        const secWebSocketProtocol = req.headers["sec-websocket-protocol"];
        let protocols = /* @__PURE__ */ new Set();
        if (secWebSocketProtocol !== void 0) {
          try {
            protocols = subprotocol.parse(secWebSocketProtocol);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Protocol header";
            abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
            return;
          }
        }
        const secWebSocketExtensions = req.headers["sec-websocket-extensions"];
        const extensions = {};
        if (this.options.perMessageDeflate && secWebSocketExtensions !== void 0) {
          const perMessageDeflate = new PerMessageDeflate({
            ...this.options.perMessageDeflate,
            isServer: true,
            maxPayload: this.options.maxPayload
          });
          try {
            const offers = extension.parse(secWebSocketExtensions);
            if (offers[PerMessageDeflate.extensionName]) {
              perMessageDeflate.accept(offers[PerMessageDeflate.extensionName]);
              extensions[PerMessageDeflate.extensionName] = perMessageDeflate;
            }
          } catch (err) {
            const message = "Invalid or unacceptable Sec-WebSocket-Extensions header";
            abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
            return;
          }
        }
        if (this.options.verifyClient) {
          const info = {
            origin: req.headers[`${version === "8" ? "sec-websocket-origin" : "origin"}`],
            secure: !!(req.socket.authorized || req.socket.encrypted),
            req
          };
          if (this.options.verifyClient.length === 2) {
            this.options.verifyClient(info, (verified, code, message, headers) => {
              if (!verified) {
                return abortHandshake(socket, code || 401, message, headers);
              }
              this.completeUpgrade(
                extensions,
                key,
                protocols,
                req,
                socket,
                head,
                cb
              );
            });
            return;
          }
          if (!this.options.verifyClient(info)) return abortHandshake(socket, 401);
        }
        this.completeUpgrade(extensions, key, protocols, req, socket, head, cb);
      }
      /**
       * Upgrade the connection to WebSocket.
       *
       * @param {Object} extensions The accepted extensions
       * @param {String} key The value of the `Sec-WebSocket-Key` header
       * @param {Set} protocols The subprotocols
       * @param {http.IncomingMessage} req The request object
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Function} cb Callback
       * @throws {Error} If called more than once with the same socket
       * @private
       */
      completeUpgrade(extensions, key, protocols, req, socket, head, cb) {
        if (!socket.readable || !socket.writable) return socket.destroy();
        if (socket[kWebSocket]) {
          throw new Error(
            "server.handleUpgrade() was called more than once with the same socket, possibly due to a misconfiguration"
          );
        }
        if (this._state > RUNNING) return abortHandshake(socket, 503);
        const digest = createHash("sha1").update(key + GUID).digest("base64");
        const headers = [
          "HTTP/1.1 101 Switching Protocols",
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Accept: ${digest}`
        ];
        const ws = new this.options.WebSocket(null, void 0, this.options);
        if (protocols.size) {
          const protocol = this.options.handleProtocols ? this.options.handleProtocols(protocols, req) : protocols.values().next().value;
          if (protocol) {
            headers.push(`Sec-WebSocket-Protocol: ${protocol}`);
            ws._protocol = protocol;
          }
        }
        if (extensions[PerMessageDeflate.extensionName]) {
          const params = extensions[PerMessageDeflate.extensionName].params;
          const value = extension.format({
            [PerMessageDeflate.extensionName]: [params]
          });
          headers.push(`Sec-WebSocket-Extensions: ${value}`);
          ws._extensions = extensions;
        }
        this.emit("headers", headers, req);
        socket.write(headers.concat("\r\n").join("\r\n"));
        socket.removeListener("error", socketOnError);
        ws.setSocket(socket, head, {
          allowSynchronousEvents: this.options.allowSynchronousEvents,
          maxBufferedChunks: this.options.maxBufferedChunks,
          maxFragments: this.options.maxFragments,
          maxPayload: this.options.maxPayload,
          skipUTF8Validation: this.options.skipUTF8Validation
        });
        if (this.clients) {
          this.clients.add(ws);
          ws.on("close", () => {
            this.clients.delete(ws);
            if (this._shouldEmitClose && !this.clients.size) {
              process.nextTick(emitClose, this);
            }
          });
        }
        cb(ws, req);
      }
    };
    module.exports = WebSocketServer;
    function addListeners(server, map) {
      for (const event of Object.keys(map)) server.on(event, map[event]);
      return function removeListeners() {
        for (const event of Object.keys(map)) {
          server.removeListener(event, map[event]);
        }
      };
    }
    function emitClose(server) {
      server._state = CLOSED;
      server.emit("close");
    }
    function socketOnError() {
      this.destroy();
    }
    function abortHandshake(socket, code, message, headers) {
      message = message || http.STATUS_CODES[code];
      headers = {
        Connection: "close",
        "Content-Type": "text/html",
        "Content-Length": Buffer.byteLength(message),
        ...headers
      };
      socket.once("finish", socket.destroy);
      socket.end(
        `HTTP/1.1 ${code} ${http.STATUS_CODES[code]}\r
` + Object.keys(headers).map((h) => `${h}: ${headers[h]}`).join("\r\n") + "\r\n\r\n" + message
      );
    }
    function abortHandshakeOrEmitwsClientError(server, req, socket, code, message, headers) {
      if (server.listenerCount("wsClientError")) {
        const err = new Error(message);
        Error.captureStackTrace(err, abortHandshakeOrEmitwsClientError);
        server.emit("wsClientError", err, socket, req);
      } else {
        abortHandshake(socket, code, message, headers);
      }
    }
  }
});

// node_modules/ws/index.js
var require_ws = __commonJS({
  "node_modules/ws/index.js"(exports, module) {
    "use strict";
    var createWebSocketStream = require_stream();
    var extension = require_extension();
    var PerMessageDeflate = require_permessage_deflate();
    var Receiver = require_receiver();
    var Sender = require_sender();
    var subprotocol = require_subprotocol();
    var WebSocket = require_websocket();
    var WebSocketServer = require_websocket_server();
    WebSocket.createWebSocketStream = createWebSocketStream;
    WebSocket.extension = extension;
    WebSocket.PerMessageDeflate = PerMessageDeflate;
    WebSocket.Receiver = Receiver;
    WebSocket.Sender = Sender;
    WebSocket.Server = WebSocketServer;
    WebSocket.subprotocol = subprotocol;
    WebSocket.WebSocket = WebSocket;
    WebSocket.WebSocketServer = WebSocketServer;
    module.exports = WebSocket;
  }
});

// node_modules/https-proxy-agent/node_modules/debug/node_modules/ms/index.js
var require_ms = __commonJS({
  "node_modules/https-proxy-agent/node_modules/debug/node_modules/ms/index.js"(exports, module) {
    var s = 1e3;
    var m = s * 60;
    var h = m * 60;
    var d = h * 24;
    var w = d * 7;
    var y = d * 365.25;
    module.exports = function(val, options) {
      options = options || {};
      var type = typeof val;
      if (type === "string" && val.length > 0) {
        return parse(val);
      } else if (type === "number" && isFinite(val)) {
        return options.long ? fmtLong(val) : fmtShort(val);
      }
      throw new Error(
        "val is not a non-empty string or a valid number. val=" + JSON.stringify(val)
      );
    };
    function parse(str) {
      str = String(str);
      if (str.length > 100) {
        return;
      }
      var match = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(
        str
      );
      if (!match) {
        return;
      }
      var n = parseFloat(match[1]);
      var type = (match[2] || "ms").toLowerCase();
      switch (type) {
        case "years":
        case "year":
        case "yrs":
        case "yr":
        case "y":
          return n * y;
        case "weeks":
        case "week":
        case "w":
          return n * w;
        case "days":
        case "day":
        case "d":
          return n * d;
        case "hours":
        case "hour":
        case "hrs":
        case "hr":
        case "h":
          return n * h;
        case "minutes":
        case "minute":
        case "mins":
        case "min":
        case "m":
          return n * m;
        case "seconds":
        case "second":
        case "secs":
        case "sec":
        case "s":
          return n * s;
        case "milliseconds":
        case "millisecond":
        case "msecs":
        case "msec":
        case "ms":
          return n;
        default:
          return void 0;
      }
    }
    function fmtShort(ms) {
      var msAbs = Math.abs(ms);
      if (msAbs >= d) {
        return Math.round(ms / d) + "d";
      }
      if (msAbs >= h) {
        return Math.round(ms / h) + "h";
      }
      if (msAbs >= m) {
        return Math.round(ms / m) + "m";
      }
      if (msAbs >= s) {
        return Math.round(ms / s) + "s";
      }
      return ms + "ms";
    }
    function fmtLong(ms) {
      var msAbs = Math.abs(ms);
      if (msAbs >= d) {
        return plural(ms, msAbs, d, "day");
      }
      if (msAbs >= h) {
        return plural(ms, msAbs, h, "hour");
      }
      if (msAbs >= m) {
        return plural(ms, msAbs, m, "minute");
      }
      if (msAbs >= s) {
        return plural(ms, msAbs, s, "second");
      }
      return ms + " ms";
    }
    function plural(ms, msAbs, n, name) {
      var isPlural = msAbs >= n * 1.5;
      return Math.round(ms / n) + " " + name + (isPlural ? "s" : "");
    }
  }
});

// node_modules/https-proxy-agent/node_modules/debug/src/common.js
var require_common = __commonJS({
  "node_modules/https-proxy-agent/node_modules/debug/src/common.js"(exports, module) {
    function setup(env) {
      createDebug.debug = createDebug;
      createDebug.default = createDebug;
      createDebug.coerce = coerce;
      createDebug.disable = disable;
      createDebug.enable = enable;
      createDebug.enabled = enabled;
      createDebug.humanize = require_ms();
      createDebug.destroy = destroy;
      Object.keys(env).forEach((key) => {
        createDebug[key] = env[key];
      });
      createDebug.names = [];
      createDebug.skips = [];
      createDebug.formatters = {};
      function selectColor(namespace) {
        let hash = 0;
        for (let i = 0; i < namespace.length; i++) {
          hash = (hash << 5) - hash + namespace.charCodeAt(i);
          hash |= 0;
        }
        return createDebug.colors[Math.abs(hash) % createDebug.colors.length];
      }
      createDebug.selectColor = selectColor;
      function createDebug(namespace) {
        let prevTime;
        let enableOverride = null;
        let namespacesCache;
        let enabledCache;
        function debug(...args) {
          if (!debug.enabled) {
            return;
          }
          const self = debug;
          const curr = Number(/* @__PURE__ */ new Date());
          const ms = curr - (prevTime || curr);
          self.diff = ms;
          self.prev = prevTime;
          self.curr = curr;
          prevTime = curr;
          args[0] = createDebug.coerce(args[0]);
          if (typeof args[0] !== "string") {
            args.unshift("%O");
          }
          let index = 0;
          args[0] = args[0].replace(/%([a-zA-Z%])/g, (match, format) => {
            if (match === "%%") {
              return "%";
            }
            index++;
            const formatter = createDebug.formatters[format];
            if (typeof formatter === "function") {
              const val = args[index];
              match = formatter.call(self, val);
              args.splice(index, 1);
              index--;
            }
            return match;
          });
          createDebug.formatArgs.call(self, args);
          const logFn = self.log || createDebug.log;
          logFn.apply(self, args);
        }
        debug.namespace = namespace;
        debug.useColors = createDebug.useColors();
        debug.color = createDebug.selectColor(namespace);
        debug.extend = extend;
        debug.destroy = createDebug.destroy;
        Object.defineProperty(debug, "enabled", {
          enumerable: true,
          configurable: false,
          get: () => {
            if (enableOverride !== null) {
              return enableOverride;
            }
            if (namespacesCache !== createDebug.namespaces) {
              namespacesCache = createDebug.namespaces;
              enabledCache = createDebug.enabled(namespace);
            }
            return enabledCache;
          },
          set: (v) => {
            enableOverride = v;
          }
        });
        if (typeof createDebug.init === "function") {
          createDebug.init(debug);
        }
        return debug;
      }
      function extend(namespace, delimiter) {
        const newDebug = createDebug(this.namespace + (typeof delimiter === "undefined" ? ":" : delimiter) + namespace);
        newDebug.log = this.log;
        return newDebug;
      }
      function enable(namespaces) {
        createDebug.save(namespaces);
        createDebug.namespaces = namespaces;
        createDebug.names = [];
        createDebug.skips = [];
        const split = (typeof namespaces === "string" ? namespaces : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
        for (const ns of split) {
          if (ns[0] === "-") {
            createDebug.skips.push(ns.slice(1));
          } else {
            createDebug.names.push(ns);
          }
        }
      }
      function matchesTemplate(search, template) {
        let searchIndex = 0;
        let templateIndex = 0;
        let starIndex = -1;
        let matchIndex = 0;
        while (searchIndex < search.length) {
          if (templateIndex < template.length && (template[templateIndex] === search[searchIndex] || template[templateIndex] === "*")) {
            if (template[templateIndex] === "*") {
              starIndex = templateIndex;
              matchIndex = searchIndex;
              templateIndex++;
            } else {
              searchIndex++;
              templateIndex++;
            }
          } else if (starIndex !== -1) {
            templateIndex = starIndex + 1;
            matchIndex++;
            searchIndex = matchIndex;
          } else {
            return false;
          }
        }
        while (templateIndex < template.length && template[templateIndex] === "*") {
          templateIndex++;
        }
        return templateIndex === template.length;
      }
      function disable() {
        const namespaces = [
          ...createDebug.names,
          ...createDebug.skips.map((namespace) => "-" + namespace)
        ].join(",");
        createDebug.enable("");
        return namespaces;
      }
      function enabled(name) {
        for (const skip of createDebug.skips) {
          if (matchesTemplate(name, skip)) {
            return false;
          }
        }
        for (const ns of createDebug.names) {
          if (matchesTemplate(name, ns)) {
            return true;
          }
        }
        return false;
      }
      function coerce(val) {
        if (val instanceof Error) {
          return val.stack || val.message;
        }
        return val;
      }
      function destroy() {
        console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
      }
      createDebug.enable(createDebug.load());
      return createDebug;
    }
    module.exports = setup;
  }
});

// node_modules/https-proxy-agent/node_modules/debug/src/browser.js
var require_browser = __commonJS({
  "node_modules/https-proxy-agent/node_modules/debug/src/browser.js"(exports, module) {
    exports.formatArgs = formatArgs;
    exports.save = save;
    exports.load = load;
    exports.useColors = useColors;
    exports.storage = localstorage();
    exports.destroy = /* @__PURE__ */ (() => {
      let warned = false;
      return () => {
        if (!warned) {
          warned = true;
          console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
        }
      };
    })();
    exports.colors = [
      "#0000CC",
      "#0000FF",
      "#0033CC",
      "#0033FF",
      "#0066CC",
      "#0066FF",
      "#0099CC",
      "#0099FF",
      "#00CC00",
      "#00CC33",
      "#00CC66",
      "#00CC99",
      "#00CCCC",
      "#00CCFF",
      "#3300CC",
      "#3300FF",
      "#3333CC",
      "#3333FF",
      "#3366CC",
      "#3366FF",
      "#3399CC",
      "#3399FF",
      "#33CC00",
      "#33CC33",
      "#33CC66",
      "#33CC99",
      "#33CCCC",
      "#33CCFF",
      "#6600CC",
      "#6600FF",
      "#6633CC",
      "#6633FF",
      "#66CC00",
      "#66CC33",
      "#9900CC",
      "#9900FF",
      "#9933CC",
      "#9933FF",
      "#99CC00",
      "#99CC33",
      "#CC0000",
      "#CC0033",
      "#CC0066",
      "#CC0099",
      "#CC00CC",
      "#CC00FF",
      "#CC3300",
      "#CC3333",
      "#CC3366",
      "#CC3399",
      "#CC33CC",
      "#CC33FF",
      "#CC6600",
      "#CC6633",
      "#CC9900",
      "#CC9933",
      "#CCCC00",
      "#CCCC33",
      "#FF0000",
      "#FF0033",
      "#FF0066",
      "#FF0099",
      "#FF00CC",
      "#FF00FF",
      "#FF3300",
      "#FF3333",
      "#FF3366",
      "#FF3399",
      "#FF33CC",
      "#FF33FF",
      "#FF6600",
      "#FF6633",
      "#FF9900",
      "#FF9933",
      "#FFCC00",
      "#FFCC33"
    ];
    function useColors() {
      if (typeof window !== "undefined" && window.process && (window.process.type === "renderer" || window.process.__nwjs)) {
        return true;
      }
      if (typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/(edge|trident)\/(\d+)/)) {
        return false;
      }
      let m;
      return typeof document !== "undefined" && document.documentElement && document.documentElement.style && document.documentElement.style.WebkitAppearance || // Is firebug? http://stackoverflow.com/a/398120/376773
      typeof window !== "undefined" && window.console && (window.console.firebug || window.console.exception && window.console.table) || // Is firefox >= v31?
      // https://developer.mozilla.org/en-US/docs/Tools/Web_Console#Styling_messages
      typeof navigator !== "undefined" && navigator.userAgent && (m = navigator.userAgent.toLowerCase().match(/firefox\/(\d+)/)) && parseInt(m[1], 10) >= 31 || // Double check webkit in userAgent just in case we are in a worker
      typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/applewebkit\/(\d+)/);
    }
    function formatArgs(args) {
      args[0] = (this.useColors ? "%c" : "") + this.namespace + (this.useColors ? " %c" : " ") + args[0] + (this.useColors ? "%c " : " ") + "+" + module.exports.humanize(this.diff);
      if (!this.useColors) {
        return;
      }
      const c = "color: " + this.color;
      args.splice(1, 0, c, "color: inherit");
      let index = 0;
      let lastC = 0;
      args[0].replace(/%[a-zA-Z%]/g, (match) => {
        if (match === "%%") {
          return;
        }
        index++;
        if (match === "%c") {
          lastC = index;
        }
      });
      args.splice(lastC, 0, c);
    }
    exports.log = console.debug || console.log || (() => {
    });
    function save(namespaces) {
      try {
        if (namespaces) {
          exports.storage.setItem("debug", namespaces);
        } else {
          exports.storage.removeItem("debug");
        }
      } catch (error) {
      }
    }
    function load() {
      let r;
      try {
        r = exports.storage.getItem("debug") || exports.storage.getItem("DEBUG");
      } catch (error) {
      }
      if (!r && typeof process !== "undefined" && "env" in process) {
        r = process.env.DEBUG;
      }
      return r;
    }
    function localstorage() {
      try {
        return localStorage;
      } catch (error) {
      }
    }
    module.exports = require_common()(exports);
    var { formatters } = module.exports;
    formatters.j = function(v) {
      try {
        return JSON.stringify(v);
      } catch (error) {
        return "[UnexpectedJSONParseError]: " + error.message;
      }
    };
  }
});

// node_modules/https-proxy-agent/node_modules/debug/src/node.js
var require_node = __commonJS({
  "node_modules/https-proxy-agent/node_modules/debug/src/node.js"(exports, module) {
    var tty = __require("tty");
    var util = __require("util");
    exports.init = init;
    exports.log = log;
    exports.formatArgs = formatArgs;
    exports.save = save;
    exports.load = load;
    exports.useColors = useColors;
    exports.destroy = util.deprecate(
      () => {
      },
      "Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`."
    );
    exports.colors = [6, 2, 3, 4, 5, 1];
    try {
      const supportsColor = __require("supports-color");
      if (supportsColor && (supportsColor.stderr || supportsColor).level >= 2) {
        exports.colors = [
          20,
          21,
          26,
          27,
          32,
          33,
          38,
          39,
          40,
          41,
          42,
          43,
          44,
          45,
          56,
          57,
          62,
          63,
          68,
          69,
          74,
          75,
          76,
          77,
          78,
          79,
          80,
          81,
          92,
          93,
          98,
          99,
          112,
          113,
          128,
          129,
          134,
          135,
          148,
          149,
          160,
          161,
          162,
          163,
          164,
          165,
          166,
          167,
          168,
          169,
          170,
          171,
          172,
          173,
          178,
          179,
          184,
          185,
          196,
          197,
          198,
          199,
          200,
          201,
          202,
          203,
          204,
          205,
          206,
          207,
          208,
          209,
          214,
          215,
          220,
          221
        ];
      }
    } catch (error) {
    }
    exports.inspectOpts = Object.keys(process.env).filter((key) => {
      return /^debug_/i.test(key);
    }).reduce((obj, key) => {
      const prop = key.substring(6).toLowerCase().replace(/_([a-z])/g, (_, k) => {
        return k.toUpperCase();
      });
      let val = process.env[key];
      if (/^(yes|on|true|enabled)$/i.test(val)) {
        val = true;
      } else if (/^(no|off|false|disabled)$/i.test(val)) {
        val = false;
      } else if (val === "null") {
        val = null;
      } else {
        val = Number(val);
      }
      obj[prop] = val;
      return obj;
    }, {});
    function useColors() {
      return "colors" in exports.inspectOpts ? Boolean(exports.inspectOpts.colors) : tty.isatty(process.stderr.fd);
    }
    function formatArgs(args) {
      const { namespace: name, useColors: useColors2 } = this;
      if (useColors2) {
        const c = this.color;
        const colorCode = "\x1B[3" + (c < 8 ? c : "8;5;" + c);
        const prefix = `  ${colorCode};1m${name} \x1B[0m`;
        args[0] = prefix + args[0].split("\n").join("\n" + prefix);
        args.push(colorCode + "m+" + module.exports.humanize(this.diff) + "\x1B[0m");
      } else {
        args[0] = getDate() + name + " " + args[0];
      }
    }
    function getDate() {
      if (exports.inspectOpts.hideDate) {
        return "";
      }
      return (/* @__PURE__ */ new Date()).toISOString() + " ";
    }
    function log(...args) {
      return process.stderr.write(util.formatWithOptions(exports.inspectOpts, ...args) + "\n");
    }
    function save(namespaces) {
      if (namespaces) {
        process.env.DEBUG = namespaces;
      } else {
        delete process.env.DEBUG;
      }
    }
    function load() {
      return process.env.DEBUG;
    }
    function init(debug) {
      debug.inspectOpts = {};
      const keys = Object.keys(exports.inspectOpts);
      for (let i = 0; i < keys.length; i++) {
        debug.inspectOpts[keys[i]] = exports.inspectOpts[keys[i]];
      }
    }
    module.exports = require_common()(exports);
    var { formatters } = module.exports;
    formatters.o = function(v) {
      this.inspectOpts.colors = this.useColors;
      return util.inspect(v, this.inspectOpts).split("\n").map((str) => str.trim()).join(" ");
    };
    formatters.O = function(v) {
      this.inspectOpts.colors = this.useColors;
      return util.inspect(v, this.inspectOpts);
    };
  }
});

// node_modules/https-proxy-agent/node_modules/debug/src/index.js
var require_src = __commonJS({
  "node_modules/https-proxy-agent/node_modules/debug/src/index.js"(exports, module) {
    if (typeof process === "undefined" || process.type === "renderer" || process.browser === true || process.__nwjs) {
      module.exports = require_browser();
    } else {
      module.exports = require_node();
    }
  }
});

// node_modules/agent-base/dist/helpers.js
var require_helpers = __commonJS({
  "node_modules/agent-base/dist/helpers.js"(exports) {
    "use strict";
    var __createBinding = exports && exports.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports && exports.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports && exports.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.req = exports.json = exports.toBuffer = void 0;
    var http = __importStar(__require("http"));
    var https = __importStar(__require("https"));
    async function toBuffer(stream) {
      let length = 0;
      const chunks = [];
      for await (const chunk of stream) {
        length += chunk.length;
        chunks.push(chunk);
      }
      return Buffer.concat(chunks, length);
    }
    exports.toBuffer = toBuffer;
    async function json(stream) {
      const buf = await toBuffer(stream);
      const str = buf.toString("utf8");
      try {
        return JSON.parse(str);
      } catch (_err) {
        const err = _err;
        err.message += ` (input: ${str})`;
        throw err;
      }
    }
    exports.json = json;
    function req(url, opts = {}) {
      const href = typeof url === "string" ? url : url.href;
      const req2 = (href.startsWith("https:") ? https : http).request(url, opts);
      const promise = new Promise((resolve, reject) => {
        req2.once("response", resolve).once("error", reject).end();
      });
      req2.then = promise.then.bind(promise);
      return req2;
    }
    exports.req = req;
  }
});

// node_modules/agent-base/dist/index.js
var require_dist = __commonJS({
  "node_modules/agent-base/dist/index.js"(exports) {
    "use strict";
    var __createBinding = exports && exports.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports && exports.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports && exports.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    var __exportStar = exports && exports.__exportStar || function(m, exports2) {
      for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports2, p)) __createBinding(exports2, m, p);
    };
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Agent = void 0;
    var net = __importStar(__require("net"));
    var http = __importStar(__require("http"));
    var https_1 = __require("https");
    __exportStar(require_helpers(), exports);
    var INTERNAL = Symbol("AgentBaseInternalState");
    var Agent = class extends http.Agent {
      constructor(opts) {
        super(opts);
        this[INTERNAL] = {};
      }
      /**
       * Determine whether this is an `http` or `https` request.
       */
      isSecureEndpoint(options) {
        if (options) {
          if (typeof options.secureEndpoint === "boolean") {
            return options.secureEndpoint;
          }
          if (typeof options.protocol === "string") {
            return options.protocol === "https:";
          }
        }
        const { stack } = new Error();
        if (typeof stack !== "string")
          return false;
        return stack.split("\n").some((l) => l.indexOf("(https.js:") !== -1 || l.indexOf("node:https:") !== -1);
      }
      // In order to support async signatures in `connect()` and Node's native
      // connection pooling in `http.Agent`, the array of sockets for each origin
      // has to be updated synchronously. This is so the length of the array is
      // accurate when `addRequest()` is next called. We achieve this by creating a
      // fake socket and adding it to `sockets[origin]` and incrementing
      // `totalSocketCount`.
      incrementSockets(name) {
        if (this.maxSockets === Infinity && this.maxTotalSockets === Infinity) {
          return null;
        }
        if (!this.sockets[name]) {
          this.sockets[name] = [];
        }
        const fakeSocket = new net.Socket({ writable: false });
        this.sockets[name].push(fakeSocket);
        this.totalSocketCount++;
        return fakeSocket;
      }
      decrementSockets(name, socket) {
        if (!this.sockets[name] || socket === null) {
          return;
        }
        const sockets = this.sockets[name];
        const index = sockets.indexOf(socket);
        if (index !== -1) {
          sockets.splice(index, 1);
          this.totalSocketCount--;
          if (sockets.length === 0) {
            delete this.sockets[name];
          }
        }
      }
      // In order to properly update the socket pool, we need to call `getName()` on
      // the core `https.Agent` if it is a secureEndpoint.
      getName(options) {
        const secureEndpoint = this.isSecureEndpoint(options);
        if (secureEndpoint) {
          return https_1.Agent.prototype.getName.call(this, options);
        }
        return super.getName(options);
      }
      createSocket(req, options, cb) {
        const connectOpts = {
          ...options,
          secureEndpoint: this.isSecureEndpoint(options)
        };
        const name = this.getName(connectOpts);
        const fakeSocket = this.incrementSockets(name);
        Promise.resolve().then(() => this.connect(req, connectOpts)).then((socket) => {
          this.decrementSockets(name, fakeSocket);
          if (socket instanceof http.Agent) {
            try {
              return socket.addRequest(req, connectOpts);
            } catch (err) {
              return cb(err);
            }
          }
          this[INTERNAL].currentSocket = socket;
          super.createSocket(req, options, cb);
        }, (err) => {
          this.decrementSockets(name, fakeSocket);
          cb(err);
        });
      }
      createConnection() {
        const socket = this[INTERNAL].currentSocket;
        this[INTERNAL].currentSocket = void 0;
        if (!socket) {
          throw new Error("No socket was returned in the `connect()` function");
        }
        return socket;
      }
      get defaultPort() {
        return this[INTERNAL].defaultPort ?? (this.protocol === "https:" ? 443 : 80);
      }
      set defaultPort(v) {
        if (this[INTERNAL]) {
          this[INTERNAL].defaultPort = v;
        }
      }
      get protocol() {
        return this[INTERNAL].protocol ?? (this.isSecureEndpoint() ? "https:" : "http:");
      }
      set protocol(v) {
        if (this[INTERNAL]) {
          this[INTERNAL].protocol = v;
        }
      }
    };
    exports.Agent = Agent;
  }
});

// node_modules/https-proxy-agent/dist/parse-proxy-response.js
var require_parse_proxy_response = __commonJS({
  "node_modules/https-proxy-agent/dist/parse-proxy-response.js"(exports) {
    "use strict";
    var __importDefault = exports && exports.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseProxyResponse = void 0;
    var debug_1 = __importDefault(require_src());
    var debug = (0, debug_1.default)("https-proxy-agent:parse-proxy-response");
    function parseProxyResponse(socket) {
      return new Promise((resolve, reject) => {
        let buffersLength = 0;
        const buffers = [];
        function read() {
          const b = socket.read();
          if (b)
            ondata(b);
          else
            socket.once("readable", read);
        }
        function cleanup() {
          socket.removeListener("end", onend);
          socket.removeListener("error", onerror);
          socket.removeListener("readable", read);
        }
        function onend() {
          cleanup();
          debug("onend");
          reject(new Error("Proxy connection ended before receiving CONNECT response"));
        }
        function onerror(err) {
          cleanup();
          debug("onerror %o", err);
          reject(err);
        }
        function ondata(b) {
          buffers.push(b);
          buffersLength += b.length;
          const buffered = Buffer.concat(buffers, buffersLength);
          const endOfHeaders = buffered.indexOf("\r\n\r\n");
          if (endOfHeaders === -1) {
            debug("have not received end of HTTP headers yet...");
            read();
            return;
          }
          const headerParts = buffered.slice(0, endOfHeaders).toString("ascii").split("\r\n");
          const firstLine = headerParts.shift();
          if (!firstLine) {
            socket.destroy();
            return reject(new Error("No header received from proxy CONNECT response"));
          }
          const firstLineParts = firstLine.split(" ");
          const statusCode = +firstLineParts[1];
          const statusText = firstLineParts.slice(2).join(" ");
          const headers = {};
          for (const header of headerParts) {
            if (!header)
              continue;
            const firstColon = header.indexOf(":");
            if (firstColon === -1) {
              socket.destroy();
              return reject(new Error(`Invalid header from proxy CONNECT response: "${header}"`));
            }
            const key = header.slice(0, firstColon).toLowerCase();
            const value = header.slice(firstColon + 1).trimStart();
            const current = headers[key];
            if (typeof current === "string") {
              headers[key] = [current, value];
            } else if (Array.isArray(current)) {
              current.push(value);
            } else {
              headers[key] = value;
            }
          }
          debug("got proxy server response: %o %o", firstLine, headers);
          cleanup();
          resolve({
            connect: {
              statusCode,
              statusText,
              headers
            },
            buffered
          });
        }
        socket.on("error", onerror);
        socket.on("end", onend);
        read();
      });
    }
    exports.parseProxyResponse = parseProxyResponse;
  }
});

// node_modules/https-proxy-agent/dist/index.js
var require_dist2 = __commonJS({
  "node_modules/https-proxy-agent/dist/index.js"(exports) {
    "use strict";
    var __createBinding = exports && exports.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports && exports.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports && exports.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    var __importDefault = exports && exports.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.HttpsProxyAgent = void 0;
    var net = __importStar(__require("net"));
    var tls = __importStar(__require("tls"));
    var assert_1 = __importDefault(__require("assert"));
    var debug_1 = __importDefault(require_src());
    var agent_base_1 = require_dist();
    var url_1 = __require("url");
    var parse_proxy_response_1 = require_parse_proxy_response();
    var debug = (0, debug_1.default)("https-proxy-agent");
    var setServernameFromNonIpHost = (options) => {
      if (options.servername === void 0 && options.host && !net.isIP(options.host)) {
        return {
          ...options,
          servername: options.host
        };
      }
      return options;
    };
    var HttpsProxyAgent = class extends agent_base_1.Agent {
      constructor(proxy, opts) {
        super(opts);
        this.options = { path: void 0 };
        this.proxy = typeof proxy === "string" ? new url_1.URL(proxy) : proxy;
        this.proxyHeaders = opts?.headers ?? {};
        debug("Creating new HttpsProxyAgent instance: %o", this.proxy.href);
        const host = (this.proxy.hostname || this.proxy.host).replace(/^\[|\]$/g, "");
        const port = this.proxy.port ? parseInt(this.proxy.port, 10) : this.proxy.protocol === "https:" ? 443 : 80;
        this.connectOpts = {
          // Attempt to negotiate http/1.1 for proxy servers that support http/2
          ALPNProtocols: ["http/1.1"],
          ...opts ? omit(opts, "headers") : null,
          host,
          port
        };
      }
      /**
       * Called when the node-core HTTP client library is creating a
       * new HTTP request.
       */
      async connect(req, opts) {
        const { proxy } = this;
        if (!opts.host) {
          throw new TypeError('No "host" provided');
        }
        let socket;
        if (proxy.protocol === "https:") {
          debug("Creating `tls.Socket`: %o", this.connectOpts);
          socket = tls.connect(setServernameFromNonIpHost(this.connectOpts));
        } else {
          debug("Creating `net.Socket`: %o", this.connectOpts);
          socket = net.connect(this.connectOpts);
        }
        const headers = typeof this.proxyHeaders === "function" ? this.proxyHeaders() : { ...this.proxyHeaders };
        const host = net.isIPv6(opts.host) ? `[${opts.host}]` : opts.host;
        let payload = `CONNECT ${host}:${opts.port} HTTP/1.1\r
`;
        if (proxy.username || proxy.password) {
          const auth = `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`;
          headers["Proxy-Authorization"] = `Basic ${Buffer.from(auth).toString("base64")}`;
        }
        headers.Host = `${host}:${opts.port}`;
        if (!headers["Proxy-Connection"]) {
          headers["Proxy-Connection"] = this.keepAlive ? "Keep-Alive" : "close";
        }
        for (const name of Object.keys(headers)) {
          payload += `${name}: ${headers[name]}\r
`;
        }
        const proxyResponsePromise = (0, parse_proxy_response_1.parseProxyResponse)(socket);
        socket.write(`${payload}\r
`);
        const { connect, buffered } = await proxyResponsePromise;
        req.emit("proxyConnect", connect);
        this.emit("proxyConnect", connect, req);
        if (connect.statusCode === 200) {
          req.once("socket", resume);
          if (opts.secureEndpoint) {
            debug("Upgrading socket connection to TLS");
            return tls.connect({
              ...omit(setServernameFromNonIpHost(opts), "host", "path", "port"),
              socket
            });
          }
          return socket;
        }
        socket.destroy();
        const fakeSocket = new net.Socket({ writable: false });
        fakeSocket.readable = true;
        req.once("socket", (s) => {
          debug("Replaying proxy buffer for failed request");
          (0, assert_1.default)(s.listenerCount("data") > 0);
          s.push(buffered);
          s.push(null);
        });
        return fakeSocket;
      }
    };
    HttpsProxyAgent.protocols = ["http", "https"];
    exports.HttpsProxyAgent = HttpsProxyAgent;
    function resume(socket) {
      socket.resume();
    }
    function omit(obj, ...keys) {
      const ret = {};
      let key;
      for (key in obj) {
        if (!keys.includes(key)) {
          ret[key] = obj[key];
        }
      }
      return ret;
    }
  }
});

// node_modules/node-edge-tts/dist/drm.js
var require_drm = __commonJS({
  "node_modules/node-edge-tts/dist/drm.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.generateSecMsGecToken_V2 = exports.generateSecMsGecToken = exports.TRUSTED_CLIENT_TOKEN = exports.SEC_MS_GEC_VERSION_V2 = exports.SEC_MS_GEC_VERSION = exports.CHROMIUM_FULL_VERSION = void 0;
    var node_crypto_1 = __require("node:crypto");
    exports.CHROMIUM_FULL_VERSION = "143.0.3650.75";
    exports.SEC_MS_GEC_VERSION = `1-${exports.CHROMIUM_FULL_VERSION}`;
    exports.SEC_MS_GEC_VERSION_V2 = `2-${exports.CHROMIUM_FULL_VERSION}`;
    exports.TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
    var WINDOWS_FILE_TIME_EPOCH = 11644473600n;
    function generateSecMsGecToken() {
      const ticks = BigInt(Math.floor(Date.now() / 1e3 + Number(WINDOWS_FILE_TIME_EPOCH))) * 10000000n;
      const roundedTicks = ticks - ticks % 3000000000n;
      const strToHash = `${roundedTicks}${exports.TRUSTED_CLIENT_TOKEN}`;
      const hash = (0, node_crypto_1.createHash)("sha256");
      hash.update(strToHash, "ascii");
      return hash.digest("hex").toUpperCase();
    }
    exports.generateSecMsGecToken = generateSecMsGecToken;
    var PREFIX = Buffer.from([
      "Q29weXJpZ2h0IChDKSBNaWNyb3NvZnQg",
      "Q29ycG9yYXRpb24uIEFsbCByaWdodHMgcmVzZXJ2ZWQu"
    ].join(""), "base64");
    var COEFFICIENTS = [
      [3895366065, 3005677776],
      [1155409094, 2296378653],
      [1005282748, 693190712],
      [3365689651, 3005795295],
      [2367603217, 3557143765],
      [827258325, 652566332],
      [3911487921, 1618477510],
      [4037392853, 2192753147],
      [101076211, 4199654362],
      [3665427040, 545047652],
      [3201434976, 1010595059],
      [2314848760, 3536931681],
      [905590982, 3137643201],
      [3410617286, 3311559015]
    ];
    var mul = Math.imul;
    var rol16 = (x) => (x << 16 | x >>> 16) >>> 0;
    function cs64Digest(data, shaDigest) {
      const keyA = (shaDigest.readUInt32LE(0) | 1) >>> 0;
      const keyB = (shaDigest.readUInt32LE(4) | 1) >>> 0;
      const factors = [
        mul(keyA, 2190031155) >>> 0,
        mul(keyB, 2190031155) >>> 0
      ];
      const terms = COEFFICIENTS.map(([coefficient], i) => mul(coefficient, factors[i % 2]) >>> 0);
      const offsets = COEFFICIENTS.map(([, offset]) => offset);
      const padded = Buffer.alloc(Math.ceil((data.length + 1) / 8) * 8);
      padded.set(data, 1);
      for (let i = 0; i < padded.length / 4; i++) {
        const word = padded.readUInt32LE(i * 4);
        let term = mul(word, i % 2 === 0 ? keyA : keyB);
        let offset = mul(rol16(word), i % 2 === 0 ? 4010109435 : 3273069531);
        if (i === 0) {
          term = term + mul(4076407578, factors[0]) >>> 0;
          offset = offset + 186253312 >>> 0;
        }
        terms.push(term >>> 0);
        offsets.push(offset >>> 0);
      }
      let swapAcc = 0;
      let swapLast = 0;
      let state = 0;
      let acc = 0;
      for (let i = 0; i < terms.length; i += 2) {
        const x = terms[i];
        const y = terms[i + 1];
        let t = rol16(offsets[i] + x >>> 0);
        let q = mul(t, 1995771700);
        swapAcc += mul(rol16(q), 3287280279) + q >>> 0;
        t = rol16(offsets[i + 1] + y >>> 0);
        q = mul(t, 411160124);
        swapLast = mul(rol16(q), 901586633) + q >>> 0;
        swapAcc = swapAcc + swapLast >>> 0;
        state = mul(state, keyA) + x >>> 0;
        for (const k of [
          3482890513,
          2265471903,
          315537773,
          629022083
        ]) {
          state = mul(rol16(state), k) >>> 0;
        }
        acc += state;
        t = mul(state, keyB) + y >>> 0;
        t = mul(rol16(t), 2725517045) >>> 0;
        t = mul(rol16(t), 3548616447) >>> 0;
        state = mul(rol16(mul(rol16(t), 2090019721)), 3215236969) >>> 0;
        acc = acc + state >>> 0;
      }
      const result = Buffer.allocUnsafe(8);
      result.writeUInt32LE((swapLast ^ state) >>> 0, 0);
      result.writeUInt32LE((swapAcc ^ acc) >>> 0, 4);
      return result;
    }
    function generateSecMsGecToken_V2(unixSeconds = Date.now() / 1e3) {
      if (!Number.isFinite(unixSeconds)) {
        throw new TypeError("unixSeconds must be a finite number");
      }
      const epochSeconds = BigInt(Math.floor(unixSeconds)) + WINDOWS_FILE_TIME_EPOCH;
      const roundedSeconds = epochSeconds - epochSeconds % 300n;
      const ticks = roundedSeconds * 10000000n;
      const data = Buffer.from(`${ticks}${exports.TRUSTED_CLIENT_TOKEN}`, "ascii");
      const sha = (0, node_crypto_1.createHash)("sha256").update(new Uint8Array(PREFIX)).update(new Uint8Array(data)).digest();
      const cs64 = cs64Digest(data, sha);
      return `${cs64.toString("hex").toUpperCase()}-` + sha.toString("hex").toUpperCase();
    }
    exports.generateSecMsGecToken_V2 = generateSecMsGecToken_V2;
  }
});

// node_modules/node-edge-tts/dist/edge-tts.js
var require_edge_tts = __commonJS({
  "node_modules/node-edge-tts/dist/edge-tts.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.EdgeTTS = void 0;
    var node_crypto_1 = __require("node:crypto");
    var node_fs_1 = __require("node:fs");
    var promises_1 = __require("node:fs/promises");
    var ws_1 = require_ws();
    var https_proxy_agent_1 = require_dist2();
    var drm_1 = require_drm();
    function escapeXml2(unsafe) {
      return unsafe.replace(/[<>&"']/g, (c) => {
        switch (c) {
          case "<":
            return "&lt;";
          case ">":
            return "&gt;";
          case "&":
            return "&amp;";
          case '"':
            return "&quot;";
          case "'":
            return "&apos;";
          default:
            return c;
        }
      });
    }
    var EdgeTTS2 = class {
      constructor({ voice = "zh-CN-XiaoyiNeural", lang = "zh-CN", outputFormat = "audio-24khz-48kbitrate-mono-mp3", saveSubtitles = false, proxy, rate = "default", pitch = "default", volume = "default", timeout = 1e4 } = {}) {
        this.voice = voice;
        this.lang = lang;
        this.outputFormat = outputFormat;
        this.saveSubtitles = saveSubtitles;
        this.proxy = proxy;
        this.rate = rate;
        this.pitch = pitch;
        this.volume = volume;
        this.timeout = timeout;
      }
      async _connectWebSocket() {
        const wsConnect = new ws_1.WebSocket(`wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1?Ocp-Apim-Subscription-Key=${drm_1.TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${(0, drm_1.generateSecMsGecToken_V2)()}&Sec-MS-GEC-Version=${drm_1.SEC_MS_GEC_VERSION_V2}`, {
          host: "speech.platform.bing.com",
          origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
          headers: {
            "Pragma": "no-cache",
            "Cache-Control": "no-cache",
            "User-Agent": `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${drm_1.CHROMIUM_FULL_VERSION.split(".")[0]}.0.0.0 Safari/537.36 Edg/${drm_1.CHROMIUM_FULL_VERSION.split(".")[0]}.0.0.0`,
            "Accept-Encoding": "gzip, deflate, br, zstd",
            "Accept-Language": "en-US,en;q=0.9"
          },
          agent: this.proxy ? new https_proxy_agent_1.HttpsProxyAgent(this.proxy) : void 0
        });
        return new Promise((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new Error("Timed out while connecting to Edge TTS"));
            wsConnect.terminate();
          }, this.timeout);
          const onOpen = () => {
            clearTimeout(timeout);
            resolve(wsConnect);
          };
          const onError = (error) => {
            clearTimeout(timeout);
            reject(error);
          };
          const onClose = () => {
            clearTimeout(timeout);
            wsConnect.off("open", onOpen);
            wsConnect.off("error", onError);
            reject(new Error("WebSocket closed before the connection was established"));
          };
          wsConnect.once("open", onOpen);
          wsConnect.on("error", onError);
          wsConnect.once("close", onClose);
        });
      }
      _saveSubFile(subFile, text, audioPath) {
        let subPath = audioPath + ".json";
        let subChars = text.split("");
        let subCharIndex = 0;
        subFile.forEach((cue, index) => {
          let fullPart = "";
          let stepIndex = 0;
          for (let sci = subCharIndex; sci < subChars.length; sci++) {
            if (subChars[sci] === cue.part[stepIndex]) {
              fullPart = fullPart + subChars[sci];
              stepIndex += 1;
            } else if (subChars[sci] === subFile?.[index + 1]?.part?.[0]) {
              subCharIndex = sci;
              break;
            } else {
              fullPart = fullPart + subChars[sci];
            }
          }
          cue.part = fullPart;
        });
        (0, node_fs_1.writeFileSync)(subPath, JSON.stringify(subFile, null, "  "), { encoding: "utf-8" });
      }
      async ttsPromise(text, audioPath) {
        const audioFile = await (0, promises_1.open)(audioPath, "w");
        const subtitles = [];
        try {
          for await (const chunk of this.streamAudio(text)) {
            if (Buffer.isBuffer(chunk)) {
              await audioFile.writeFile(chunk);
            } else {
              subtitles.push(chunk);
            }
          }
          if (this.saveSubtitles) {
            this._saveSubFile(subtitles, text, audioPath);
          }
        } finally {
          await audioFile.close();
        }
      }
      /**
       * Stream audio and optional word boundaries until turn.end.
       * The timeout includes the handshake. Errors reject the pending iteration;
       * stopping consumption early terminates the connection.
       */
      async *streamAudio(text) {
        const started = Date.now();
        const wsConnect = await this._connectWebSocket();
        const queue = [];
        let done = false;
        let failure;
        let resolveWait;
        const wake = () => {
          const resolve = resolveWait;
          resolveWait = void 0;
          if (resolve)
            resolve();
        };
        const cleanup = () => {
          clearTimeout(timeout);
          wsConnect.off("message", onMessage);
          wsConnect.off("error", onError);
          wsConnect.off("close", onClose);
        };
        const finish = (error) => {
          if (done)
            return;
          done = true;
          failure = error;
          cleanup();
          wake();
          if (error)
            wsConnect.terminate();
          else
            wsConnect.close();
        };
        const onError = (error) => finish(error);
        const onClose = (code) => finish(new Error(`WebSocket closed before turn.end (code ${code})`));
        const onMessage = (data, isBinary) => {
          if (isBinary) {
            if (data.length < 2) {
              finish(new Error("Invalid audio frame header"));
              return;
            }
            const payloadOffset = data.readUInt16BE(0) + 2;
            if (payloadOffset > data.length) {
              finish(new Error("Invalid audio frame header length"));
              return;
            }
            const audioData = data.subarray(payloadOffset);
            if (audioData.length > 0) {
              queue.push(audioData);
              wake();
            }
          } else {
            const message = data.toString();
            if (message.includes("Path:turn.end")) {
              finish();
            } else if (message.includes("Path:audio.metadata") && this.saveSubtitles) {
              try {
                const metadata = JSON.parse(message.slice(message.indexOf("\r\n\r\n") + 4));
                metadata.Metadata.forEach((element) => {
                  if (element.Type === "WordBoundary") {
                    queue.push({
                      part: element.Data.text.Text,
                      start: Math.floor(element.Data.Offset / 1e4),
                      end: Math.floor((element.Data.Offset + element.Data.Duration) / 1e4)
                    });
                  }
                });
                wake();
              } catch (error) {
                finish(error);
              }
            }
          }
        };
        const timeout = setTimeout(() => finish(new Error("Timed out waiting for Edge TTS")), Math.max(0, this.timeout - (Date.now() - started)));
        wsConnect.on("message", onMessage);
        wsConnect.on("error", onError);
        wsConnect.on("close", onClose);
        try {
          if (wsConnect.readyState !== ws_1.WebSocket.OPEN) {
            throw new Error("WebSocket closed before synthesis started");
          }
          wsConnect.send(`Content-Type:application/json; charset=utf-8\r
Path:speech.config\r
\r
` + JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: {
                    sentenceBoundaryEnabled: "false",
                    wordBoundaryEnabled: "true"
                  },
                  outputFormat: this.outputFormat
                }
              }
            }
          }));
          const requestId = (0, node_crypto_1.randomBytes)(16).toString("hex");
          wsConnect.send(`X-RequestId:${requestId}\r
Content-Type:application/ssml+xml\r
Path:ssml\r
\r
<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${this.lang}">
          <voice name="${this.voice}">
            <prosody rate="${this.rate}" pitch="${this.pitch}" volume="${this.volume}">
              ${escapeXml2(text)}
            </prosody>
          </voice>
        </speak>`);
          while (true) {
            if (failure)
              throw failure;
            const chunk = queue.shift();
            if (chunk !== void 0) {
              yield chunk;
            } else if (done) {
              return;
            } else {
              await new Promise((resolve) => {
                resolveWait = resolve;
              });
            }
          }
        } finally {
          cleanup();
          if (!done) {
            done = true;
            wsConnect.terminate();
          }
        }
      }
    };
    exports.EdgeTTS = EdgeTTS2;
  }
});

// src/server/app.ts
import fs2 from "node:fs/promises";
import path2 from "node:path";
import { fileURLToPath } from "node:url";

// src/utils/geofence.ts
var DEFAULT_STORE_LATITUDE = -6.0246;
var DEFAULT_STORE_LONGITUDE = 106.0699;
var DEFAULT_CHECKIN_RADIUS_METERS = 200;
var EARTH_RADIUS_METERS = 6371e3;
function toRadians(deg) {
  return deg * Math.PI / 180;
}
function isValidCoordinatePair(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}
function haversineDistanceMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}
function sanitizeRadiusMeters(radius) {
  if (typeof radius !== "number" || !Number.isFinite(radius)) {
    return DEFAULT_CHECKIN_RADIUS_METERS;
  }
  return Math.max(50, Math.min(2e3, Math.round(radius)));
}
function evaluateStoreGeofence(userLat, userLng, targetLat = DEFAULT_STORE_LATITUDE, targetLng = DEFAULT_STORE_LONGITUDE, radiusMeters = DEFAULT_CHECKIN_RADIUS_METERS) {
  const safeTargetLat = isValidCoordinatePair(targetLat, targetLng) ? targetLat : DEFAULT_STORE_LATITUDE;
  const safeTargetLng = isValidCoordinatePair(targetLat, targetLng) ? targetLng : DEFAULT_STORE_LONGITUDE;
  const safeRadius = sanitizeRadiusMeters(radiusMeters);
  if (!isValidCoordinatePair(userLat, userLng)) {
    return {
      validCoordinates: false,
      withinRadius: false,
      distanceMeters: Infinity,
      radiusMeters: safeRadius,
      targetLatitude: safeTargetLat,
      targetLongitude: safeTargetLng
    };
  }
  const dist = Math.round(
    haversineDistanceMeters(userLat, userLng, safeTargetLat, safeTargetLng)
  );
  return {
    validCoordinates: true,
    withinRadius: dist <= safeRadius,
    distanceMeters: dist,
    radiusMeters: safeRadius,
    targetLatitude: safeTargetLat,
    targetLongitude: safeTargetLng
  };
}

// src/utils/voiceText.ts
var ACRONYM_TOKENS = /* @__PURE__ */ new Set(["SMT", "VIP", "CR", "WIB", "L1", "L2", "L1-A", "L1-B", "L2-A"]);
function toNaturalIndonesianName(raw) {
  const cleaned = raw.trim().replace(/\.{2,}/g, " ").replace(/[_/\\]+/g, " ").replace(/\([^)]*\)/g, " ").replace(/[^a-zA-Z0-9\s.'-]/g, " ").replace(/\s+/g, " ").replace(/^[.\s-]+|[.\s-]+$/g, "").trim();
  if (!cleaned) return "petugas SMT";
  return cleaned.split(" ").map((word) => {
    if (!word) return "";
    const upper = word.toUpperCase();
    if (ACRONYM_TOKENS.has(upper)) return upper;
    return word.split("-").map((part) => {
      if (!part) return "";
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    }).join("-");
  }).filter(Boolean).join(" ");
}
function buildStationAnnouncementText(smtName) {
  const naturalName = toNaturalIndonesianName(smtName);
  return `Kepada ${naturalName}, agar bersiap untuk menyambut customer di entrance utama.`;
}
function normalizeAnnouncementScript(raw) {
  const trimmed = raw.trim().replace(/\.{2,}/g, " ").replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^Kepada\s+(.+?),?\s+(agar\s+bersiap.*)$/i);
  if (match) {
    const naturalName = toNaturalIndonesianName(match[1]);
    const rest = match[2].replace(/\s+/g, " ").trim();
    const ended = /[.!?]$/.test(rest) ? rest : `${rest}.`;
    return `Kepada ${naturalName}, ${ended}`;
  }
  return trimmed;
}

// src/utils/wibTime.ts
var WIB_TIMEZONE = "Asia/Jakarta";
function getWibParts(dateInput = /* @__PURE__ */ new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: WIB_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  const parts = formatter.formatToParts(dateInput);
  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  const rawHour = Number(map.hour ?? "0");
  const hours = rawHour === 24 ? 0 : rawHour;
  const minutes = Number(map.minute ?? "0");
  const seconds = Number(map.second ?? "0");
  const date = `${map.year}-${map.month}-${map.day}`;
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  const time = `${hh}:${mm}:${ss}`;
  return {
    date,
    time,
    hours,
    minutes,
    seconds,
    minutesOfDay: hours * 60 + minutes,
    isoWib: `${date}T${time}+07:00`
  };
}
function parseClosingMinutes(closingTimeWib) {
  const [hStr, mStr] = closingTimeWib.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    return 22 * 60 + 10;
  }
  return h * 60 + m;
}
function isPastClosingWib(dateInput, closingTimeWib = "22:10") {
  const wib = getWibParts(dateInput);
  return wib.minutesOfDay >= parseClosingMinutes(closingTimeWib);
}

// src/shared/queueLogic.ts
var ROTATION_ORDER = ["L1-A", "L1-B", "L2-A"];
var DEFAULT_STANDBY_SLOTS = [
  {
    slotCode: "L1-A",
    floor: 1,
    entranceName: "Gate Entrance 1, Floor 1",
    shortLabel: "Lantai 1 \xB7 Pos A",
    active: true
  },
  {
    slotCode: "L1-B",
    floor: 1,
    entranceName: "Gate Entrance 1, Floor 1",
    shortLabel: "Lantai 1 \xB7 Pos B",
    active: true
  },
  {
    slotCode: "L2-A",
    floor: 2,
    entranceName: "Gate Entrance 2, Floor 2",
    shortLabel: "Lantai 2 \xB7 Pos A",
    active: true
  }
];
var DEFAULT_SMT_MASTER = [
  {
    employeeId: "SMT-101",
    smtName: "Rizky Pratama",
    photoUrl: "/src/assets/images/smt_rizky_portrait_1797516624465.jpg",
    activeStatus: "ACTIVE",
    role: "LEAD_SMT",
    specialty: "Living & Sofa Specialist"
  },
  {
    employeeId: "SMT-102",
    smtName: "Nadia Kusuma",
    photoUrl: "/src/assets/images/smt_nadia_portrait_1797516627407.jpg",
    activeStatus: "ACTIVE",
    role: "SENIOR_SMT",
    specialty: "Dining & Kitchen Design"
  },
  {
    employeeId: "SMT-103",
    smtName: "Fajar Ramadhan",
    photoUrl: "/src/assets/images/smt_fajar_portrait_1797516628524.jpg",
    activeStatus: "ACTIVE",
    role: "SMT",
    specialty: "Mattress & Bedroom"
  },
  {
    employeeId: "SMT-104",
    smtName: "Siti Rahmawati",
    photoUrl: "/src/assets/images/smt_siti_portrait_1797516628817.jpg",
    activeStatus: "ACTIVE",
    role: "SENIOR_SMT",
    specialty: "Ashley & Nordia Collection"
  },
  {
    employeeId: "SMT-105",
    smtName: "Bagas Saputra",
    photoUrl: "/src/assets/images/smt_bagas_portrait_1797516628001.jpg",
    activeStatus: "ACTIVE",
    role: "SMT",
    specialty: "Home Organizer & Decor"
  },
  {
    employeeId: "SMT-106",
    smtName: "Dewi Lestari",
    photoUrl: "/src/assets/images/smt_dewi_portrait_1797516630924.jpg",
    activeStatus: "ACTIVE",
    role: "SMT",
    specialty: "Table & Cabinet Series"
  },
  {
    employeeId: "SMT-107",
    smtName: "Andika Wijaya",
    photoUrl: "",
    activeStatus: "ACTIVE",
    role: "SMT",
    specialty: "Commercial & Office Furn"
  },
  {
    employeeId: "SMT-108",
    smtName: "Putri Maharani",
    photoUrl: "",
    activeStatus: "ACTIVE",
    role: "SMT",
    specialty: "Kids Space & KELS"
  }
];
function makeId(prefix, seq, now) {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const ts = now.getTime().toString(36).toUpperCase();
  return `${prefix}-${ts}-${seq}-${rand}`;
}
function cloneDb(db) {
  return JSON.parse(JSON.stringify(db));
}
function createInitialDatabase(now = /* @__PURE__ */ new Date()) {
  const wib = getWibParts(now);
  const activeSmts = DEFAULT_SMT_MASTER.filter((s) => s.activeStatus === "ACTIVE");
  const dailyQueue = activeSmts.map((smt, idx) => ({
    queueId: `Q-${wib.date}-${String(idx + 1).padStart(3, "0")}`,
    date: wib.date,
    employeeId: smt.employeeId,
    smtName: smt.smtName,
    queueNumber: idx + 1,
    queueStatus: "WAITING",
    createdAt: wib.isoWib,
    updatedAt: wib.isoWib
  }));
  const firstSmt = dailyQueue[0];
  const initialAnnouncement = firstSmt ? [
    {
      eventId: `ANN-${wib.date}-001`,
      sequence: 1,
      employeeId: firstSmt.employeeId,
      smtName: firstSmt.smtName,
      entrance: "Gate Entrance 1, Floor 1",
      floor: 1,
      standbySlot: "L1-A",
      message: buildStationAnnouncementText(firstSmt.smtName),
      createdAt: wib.isoWib
    }
  ] : [];
  return {
    settings: {
      storeName: "Informa Cilegon Center Mall",
      closingTimeWib: "22:10",
      nextDispatchIndex: 0,
      systemStatus: "OPEN",
      reportStatus: "IN_PROGRESS",
      operationalDate: wib.date,
      lastClosingTimestamp: null,
      storeLatitude: DEFAULT_STORE_LATITUDE,
      storeLongitude: DEFAULT_STORE_LONGITUDE,
      checkInRadiusMeters: DEFAULT_CHECKIN_RADIUS_METERS,
      slots: cloneDbSlots(DEFAULT_STANDBY_SLOTS)
    },
    smtMaster: JSON.parse(JSON.stringify(DEFAULT_SMT_MASTER)),
    dailyQueue,
    buddySessions: [],
    transactions: [],
    dailyReports: [],
    auditLog: [
      {
        id: makeId("AUD", 1, now),
        timestamp: wib.isoWib,
        user: "SYSTEM",
        action: "INITIALIZE_DAILY_QUEUE",
        previousValue: "NONE",
        newValue: `Date=${wib.date}, SMT=${dailyQueue.length}, Rotation=L1-A`
      }
    ],
    announcements: initialAnnouncement,
    processedOpIds: [],
    nextQueueSequence: dailyQueue.length + 1,
    announcementSequence: initialAnnouncement.length + 1,
    stateVersion: 1
  };
}
function cloneDbSlots(slots) {
  return slots.map((s) => ({ ...s }));
}
function getWaitingQueue(db) {
  return db.dailyQueue.filter((q) => q.date === db.settings.operationalDate && q.queueStatus === "WAITING").sort((a, b) => a.queueNumber - b.queueNumber || a.createdAt.localeCompare(b.createdAt));
}
function getActiveSessions(db, date) {
  const targetDate = date ?? db.settings.operationalDate;
  return db.buddySessions.filter(
    (s) => s.date === targetDate && s.sessionStatus === "ACTIVE"
  );
}
function selectNextAvailableSlot(db) {
  const activeSessions = getActiveSessions(db);
  const occupiedSlots = new Set(activeSessions.map((s) => s.standbySlot));
  const enabledSlots = db.settings.slots.filter((s) => s.active);
  if (enabledSlots.length === 0) return null;
  const totalOrder = ROTATION_ORDER.length;
  const startIdx = (db.settings.nextDispatchIndex % totalOrder + totalOrder) % totalOrder;
  for (let offset = 0; offset < totalOrder; offset++) {
    const idx = (startIdx + offset) % totalOrder;
    const slotCode = ROTATION_ORDER[idx];
    const slotConfig = enabledSlots.find((s) => s.slotCode === slotCode);
    if (!slotConfig) continue;
    if (!occupiedSlots.has(slotCode)) {
      return {
        slot: slotConfig,
        slotIndex: idx,
        nextIndex: (idx + 1) % totalOrder
      };
    }
  }
  return null;
}
function appendAudit(db, user, action, previousValue, newValue, now) {
  const wib = getWibParts(now);
  const entry = {
    id: makeId("AUD", db.auditLog.length + 1, now),
    timestamp: wib.isoWib,
    user,
    action,
    previousValue,
    newValue
  };
  db.auditLog.unshift(entry);
  if (db.auditLog.length > 500) {
    db.auditLog.length = 500;
  }
}
function createPromotionAnnouncement(db, nextWaiting, now) {
  if (!nextWaiting) return;
  const preview = selectNextAvailableSlot(db);
  const targetSlot = preview?.slot ?? db.settings.slots[db.settings.nextDispatchIndex % 3] ?? DEFAULT_STANDBY_SLOTS[0];
  const wib = getWibParts(now);
  const seq = db.announcementSequence++;
  const event = {
    eventId: `ANN-${wib.date}-${String(seq).padStart(4, "0")}`,
    sequence: seq,
    employeeId: nextWaiting.employeeId,
    smtName: nextWaiting.smtName,
    entrance: targetSlot.entranceName,
    floor: targetSlot.floor,
    standbySlot: targetSlot.slotCode,
    message: buildStationAnnouncementText(nextWaiting.smtName),
    createdAt: wib.isoWib
  };
  db.announcements.unshift(event);
  if (db.announcements.length > 50) {
    db.announcements.length = 50;
  }
}
function buildDailyReportForDate(db, date, closingTimestamp, finalStatus) {
  const sessions = db.buddySessions.filter((s) => s.date === date);
  const completedSessions = sessions.filter((s) => s.sessionStatus === "COMPLETED");
  const unfinishedSessions = sessions.filter(
    (s) => s.sessionStatus === "ACTIVE" || s.sessionStatus === "UNFINISHED"
  );
  const successSessions = completedSessions.filter((s) => s.transactionStatus === "SUCCESS");
  const noTxSessions = completedSessions.filter((s) => s.transactionStatus === "NO_TRANSACTION");
  const dayTxs = db.transactions.filter((t) => t.date === date);
  const totalSales = dayTxs.reduce((sum, t) => sum + t.transactionValue, 0);
  const avgDuration = completedSessions.length > 0 ? Math.round(
    completedSessions.reduce((sum, s) => sum + s.durationSeconds, 0) / completedSessions.length
  ) : 0;
  const distinctSmts = new Set(
    db.dailyQueue.filter((q) => q.date === date).map((q) => q.employeeId)
  );
  return {
    date,
    totalSmt: distinctSmts.size,
    totalBuddy: completedSessions.length,
    successfulTransactions: successSessions.length,
    noTransactions: noTxSessions.length,
    unfinishedSessions: unfinishedSessions.length,
    totalSales,
    averageDurationSeconds: avgDuration,
    closingTime: closingTimestamp,
    reportStatus: finalStatus
  };
}
function upsertDailyReport(db, report) {
  const idx = db.dailyReports.findIndex((r) => r.date === report.date);
  if (idx >= 0) {
    db.dailyReports[idx] = report;
  } else {
    db.dailyReports.unshift(report);
  }
}
function recordOpId(db, opId) {
  if (!opId) return;
  db.processedOpIds.push(opId);
  if (db.processedOpIds.length > 1e3) {
    db.processedOpIds = db.processedOpIds.slice(-500);
  }
}
function evaluateClosingAndRollover(inputDb, now = /* @__PURE__ */ new Date(), actor = "SYSTEM_CLOCK") {
  const db = cloneDb(inputDb);
  const wib = getWibParts(now);
  let changed = false;
  if (wib.date > db.settings.operationalDate) {
    const prevDate = db.settings.operationalDate;
    for (const session of db.buddySessions) {
      if (session.date === prevDate && session.sessionStatus === "ACTIVE") {
        session.sessionStatus = "UNFINISHED";
        session.endTime = wib.isoWib;
        session.notes = (session.notes ? `${session.notes} | ` : "") + "Auto-marked UNFINISHED on day rollover";
      }
    }
    const prevExisting = db.dailyReports.find((r) => r.date === prevDate);
    if (!prevExisting || prevExisting.reportStatus !== "FINALIZED") {
      const hasUnfinished = db.buddySessions.some(
        (s) => s.date === prevDate && s.sessionStatus === "UNFINISHED"
      );
      const report = buildDailyReportForDate(
        db,
        prevDate,
        db.settings.lastClosingTimestamp ?? wib.isoWib,
        hasUnfinished ? "PENDING_RECONCILIATION" : "FINALIZED"
      );
      upsertDailyReport(db, report);
    }
    for (const q of db.dailyQueue) {
      if (q.date === prevDate && (q.queueStatus === "WAITING" || q.queueStatus === "PAUSED")) {
        q.queueStatus = "FROZEN";
        q.updatedAt = wib.isoWib;
      }
    }
    const activeSmts = db.smtMaster.filter((s) => s.activeStatus === "ACTIVE");
    const newEntries = activeSmts.map((smt, idx) => ({
      queueId: `Q-${wib.date}-${String(idx + 1).padStart(3, "0")}`,
      date: wib.date,
      employeeId: smt.employeeId,
      smtName: smt.smtName,
      queueNumber: idx + 1,
      queueStatus: "WAITING",
      createdAt: wib.isoWib,
      updatedAt: wib.isoWib
    }));
    db.dailyQueue.push(...newEntries);
    db.nextQueueSequence = newEntries.length + 1;
    db.settings.operationalDate = wib.date;
    db.settings.nextDispatchIndex = 0;
    db.settings.systemStatus = "OPEN";
    db.settings.reportStatus = "IN_PROGRESS";
    db.settings.lastClosingTimestamp = null;
    if (newEntries[0]) {
      createPromotionAnnouncement(db, newEntries[0], now);
    }
    appendAudit(
      db,
      actor,
      "DAILY_ROLLOVER_NEW_DAY",
      prevDate,
      `${wib.date} (Rotation reset to L1-A, ${newEntries.length} SMT queued)`,
      now
    );
    db.stateVersion += 1;
    changed = true;
  }
  const closingMins = parseClosingMinutes(db.settings.closingTimeWib);
  if (wib.minutesOfDay >= closingMins && db.settings.operationalDate === wib.date) {
    for (const q of db.dailyQueue) {
      if (q.date === wib.date && (q.queueStatus === "WAITING" || q.queueStatus === "PAUSED")) {
        q.queueStatus = "FROZEN";
        q.updatedAt = wib.isoWib;
        changed = true;
      }
    }
    const activeNow = getActiveSessions(db, wib.date);
    if (activeNow.length > 0) {
      if (db.settings.systemStatus !== "CLOSING") {
        const prev = db.settings.systemStatus;
        db.settings.systemStatus = "CLOSING";
        db.settings.reportStatus = "PENDING_RECONCILIATION";
        db.settings.lastClosingTimestamp = db.settings.lastClosingTimestamp ?? wib.isoWib;
        appendAudit(
          db,
          actor,
          "DAILY_CLOSING_INITIATED",
          prev,
          `CLOSING (${activeNow.length} active buddy sessions still running)`,
          now
        );
        changed = true;
      }
    } else {
      const alreadyFinalized = db.dailyReports.some(
        (r) => r.date === wib.date && r.reportStatus === "FINALIZED"
      );
      if (db.settings.systemStatus !== "CLOSED" || !alreadyFinalized) {
        const prev = db.settings.systemStatus;
        const closeTs = db.settings.lastClosingTimestamp ?? wib.isoWib;
        db.settings.systemStatus = "CLOSED";
        db.settings.reportStatus = "FINALIZED";
        db.settings.lastClosingTimestamp = closeTs;
        const finalReport = buildDailyReportForDate(db, wib.date, closeTs, "FINALIZED");
        upsertDailyReport(db, finalReport);
        appendAudit(
          db,
          actor,
          "DAILY_CLOSING_FINALIZED",
          prev,
          `CLOSED (Total Buddy=${finalReport.totalBuddy}, Sales=${finalReport.totalSales})`,
          now
        );
        changed = true;
      }
    }
  }
  if (changed) {
    db.stateVersion += 1;
  }
  return { db, changed };
}
function startBuddySession(inputDb, params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const { db } = evaluateClosingAndRollover(inputDb, now, params.actor);
  const wib = getWibParts(now);
  if (params.opId && db.processedOpIds.includes(params.opId)) {
    const existing = db.buddySessions.find(
      (s) => s.date === db.settings.operationalDate && s.employeeId === params.employeeId && s.sessionStatus === "ACTIVE"
    );
    return { ok: true, db, idempotentReplay: true, data: existing };
  }
  const closingMins = parseClosingMinutes(db.settings.closingTimeWib);
  if (db.settings.systemStatus !== "OPEN" || wib.minutesOfDay >= closingMins) {
    return {
      ok: false,
      db,
      code: "STORE_CLOSING",
      error: `Pendaftaran buddy ditutup setelah pukul ${db.settings.closingTimeWib} WIB.`
    };
  }
  const activeSessions = getActiveSessions(db);
  if (activeSessions.some((s) => s.employeeId === params.employeeId)) {
    return {
      ok: false,
      db,
      code: "ALREADY_IN_BUDDY",
      error: "SMT sedang memiliki sesi buddy aktif dan tidak dapat memulai sesi ganda."
    };
  }
  const waiting = getWaitingQueue(db);
  const firstEligible = waiting[0];
  if (!firstEligible) {
    return {
      ok: false,
      db,
      code: "QUEUE_EMPTY",
      error: "Tidak ada SMT yang menunggu di antrian."
    };
  }
  if (firstEligible.employeeId !== params.employeeId) {
    return {
      ok: false,
      db,
      code: "NOT_FIRST_IN_QUEUE",
      error: `Sesuai aturan FIFO, giliran pertama saat ini adalah ${firstEligible.smtName} (#${firstEligible.queueNumber}).`
    };
  }
  const assignment = selectNextAvailableSlot(db);
  if (!assignment) {
    return {
      ok: false,
      db,
      code: "ALL_SLOTS_FULL",
      error: "Semua 3 posisi standby (L1-A, L1-B, L2-A) sedang terisi."
    };
  }
  const prevDispatchIdx = db.settings.nextDispatchIndex;
  firstEligible.queueStatus = "BUDDY";
  firstEligible.updatedAt = wib.isoWib;
  const session = {
    sessionId: makeId("SES", db.buddySessions.length + 1, now),
    date: db.settings.operationalDate,
    employeeId: firstEligible.employeeId,
    smtName: firstEligible.smtName,
    entrance: assignment.slot.entranceName,
    standbySlot: assignment.slot.slotCode,
    startTime: wib.isoWib,
    endTime: null,
    durationSeconds: 0,
    sessionStatus: "ACTIVE",
    transactionStatus: "PENDING",
    transactionValue: 0
  };
  db.buddySessions.unshift(session);
  db.settings.nextDispatchIndex = assignment.nextIndex;
  const updatedWaiting = getWaitingQueue(db);
  createPromotionAnnouncement(db, updatedWaiting[0], now);
  recordOpId(db, params.opId);
  appendAudit(
    db,
    params.actor,
    "START_BUDDY_SESSION",
    `Queue#${firstEligible.queueNumber}, nextIdx=${prevDispatchIdx}`,
    `Slot=${assignment.slot.slotCode}, Session=${session.sessionId}, nextIdx=${assignment.nextIndex}`,
    now
  );
  db.stateVersion += 1;
  return { ok: true, db, data: session };
}
function completeBuddySession(inputDb, params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const db = cloneDb(inputDb);
  const wib = getWibParts(now);
  if (params.opId && db.processedOpIds.includes(params.opId)) {
    const existingSession = db.buddySessions.find((s) => s.sessionId === params.sessionId);
    const existingTx = db.transactions.find((t) => t.sessionId === params.sessionId);
    if (existingSession) {
      return {
        ok: true,
        db,
        idempotentReplay: true,
        data: { session: existingSession, transaction: existingTx }
      };
    }
  }
  const session = db.buddySessions.find((s) => s.sessionId === params.sessionId);
  if (!session) {
    return { ok: false, db, code: "SESSION_NOT_FOUND", error: "Sesi buddy tidak ditemukan." };
  }
  if (session.sessionStatus !== "ACTIVE" && session.sessionStatus !== "UNFINISHED") {
    const existingTx = db.transactions.find((t) => t.sessionId === session.sessionId);
    return {
      ok: true,
      db,
      idempotentReplay: true,
      data: { session, transaction: existingTx }
    };
  }
  const txVal = Number(params.transactionValue ?? 0);
  if (params.outcome === "SUCCESS" && (!Number.isFinite(txVal) || txVal <= 0)) {
    return {
      ok: false,
      db,
      code: "INVALID_TRANSACTION_AMOUNT",
      error: "Nominal transaksi harus lebih besar dari Rp 0 untuk Transaksi Berhasil."
    };
  }
  const startMs = Date.parse(session.startTime);
  const endMs = now.getTime();
  const durationSeconds = Number.isFinite(startMs) ? Math.max(1, Math.round((endMs - startMs) / 1e3)) : 0;
  session.endTime = wib.isoWib;
  session.durationSeconds = durationSeconds;
  session.sessionStatus = "COMPLETED";
  session.transactionStatus = params.outcome;
  session.transactionValue = params.outcome === "SUCCESS" ? Math.round(txVal) : 0;
  let createdTx;
  if (params.outcome === "SUCCESS") {
    const alreadyHasTx = db.transactions.some((t) => t.sessionId === session.sessionId);
    if (!alreadyHasTx) {
      createdTx = {
        transactionId: makeId("TRX", db.transactions.length + 1, now),
        sessionId: session.sessionId,
        date: session.date,
        employeeId: session.employeeId,
        smtName: session.smtName,
        transactionValue: session.transactionValue,
        transactionTime: wib.isoWib,
        entrance: session.entrance,
        standbySlot: session.standbySlot
      };
      db.transactions.unshift(createdTx);
    }
  }
  const closingMins = parseClosingMinutes(db.settings.closingTimeWib);
  const isSameDayAndOpen = session.date === db.settings.operationalDate && db.settings.systemStatus === "OPEN" && wib.minutesOfDay < closingMins;
  const existingQueueRow = db.dailyQueue.find(
    (q) => q.date === db.settings.operationalDate && q.employeeId === session.employeeId
  );
  if (isSameDayAndOpen) {
    const newSeq = db.nextQueueSequence++;
    if (existingQueueRow) {
      existingQueueRow.queueNumber = newSeq;
      existingQueueRow.queueStatus = "WAITING";
      existingQueueRow.updatedAt = wib.isoWib;
    } else {
      db.dailyQueue.push({
        queueId: `Q-${db.settings.operationalDate}-${String(newSeq).padStart(3, "0")}`,
        date: db.settings.operationalDate,
        employeeId: session.employeeId,
        smtName: session.smtName,
        queueNumber: newSeq,
        queueStatus: "WAITING",
        createdAt: wib.isoWib,
        updatedAt: wib.isoWib
      });
    }
  } else if (existingQueueRow) {
    existingQueueRow.queueStatus = "FROZEN";
    existingQueueRow.updatedAt = wib.isoWib;
  }
  recordOpId(db, params.opId);
  appendAudit(
    db,
    params.actor,
    params.outcome === "SUCCESS" ? "COMPLETE_BUDDY_SALE" : "COMPLETE_BUDDY_NO_SALE",
    `Session=${session.sessionId} ACTIVE`,
    `Status=COMPLETED, Outcome=${params.outcome}, Value=${session.transactionValue}, Duration=${durationSeconds}s`,
    now
  );
  const evaluated = evaluateClosingAndRollover(db, now, params.actor);
  evaluated.db.stateVersion += 1;
  return {
    ok: true,
    db: evaluated.db,
    data: { session, transaction: createdTx }
  };
}
function togglePauseSmt(inputDb, params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const { db } = evaluateClosingAndRollover(inputDb, now, params.actor);
  const wib = getWibParts(now);
  if (db.settings.systemStatus !== "OPEN") {
    return {
      ok: false,
      db,
      code: "STORE_CLOSING",
      error: "Antrian sedang dibekukan karena status operasional CLOSING/CLOSED."
    };
  }
  const row = db.dailyQueue.find(
    (q) => q.date === db.settings.operationalDate && q.employeeId === params.employeeId
  );
  if (!row) {
    return { ok: false, db, code: "NOT_IN_QUEUE", error: "SMT tidak ditemukan di antrian hari ini." };
  }
  if (row.queueStatus === "BUDDY") {
    return {
      ok: false,
      db,
      code: "ACTIVE_BUDDY",
      error: "Tidak dapat pause/resume saat SMT sedang dalam sesi buddy aktif."
    };
  }
  const prev = row.queueStatus;
  if (params.action === "PAUSE") {
    if (row.queueStatus === "PAUSED") return { ok: true, db, data: row };
    row.queueStatus = "PAUSED";
    row.updatedAt = wib.isoWib;
    const waiting = getWaitingQueue(db);
    if (waiting[0]) {
      createPromotionAnnouncement(db, waiting[0], now);
    }
  } else {
    if (row.queueStatus === "WAITING") return { ok: true, db, data: row };
    row.queueStatus = "WAITING";
    row.updatedAt = wib.isoWib;
  }
  appendAudit(db, params.actor, `SMT_${params.action}`, `${row.employeeId}:${prev}`, `${row.employeeId}:${row.queueStatus}`, now);
  db.stateVersion += 1;
  return { ok: true, db, data: row };
}
function cancelBuddySession(inputDb, params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const db = cloneDb(inputDb);
  const wib = getWibParts(now);
  const session = db.buddySessions.find((s) => s.sessionId === params.sessionId);
  if (!session) {
    return { ok: false, db, code: "SESSION_NOT_FOUND", error: "Sesi buddy tidak ditemukan." };
  }
  if (session.sessionStatus !== "ACTIVE" && session.sessionStatus !== "UNFINISHED") {
    return { ok: false, db, code: "ALREADY_CLOSED", error: "Sesi sudah selesai atau dibatalkan." };
  }
  const startMs = Date.parse(session.startTime);
  session.endTime = wib.isoWib;
  session.durationSeconds = Number.isFinite(startMs) ? Math.max(0, Math.round((now.getTime() - startMs) / 1e3)) : 0;
  session.sessionStatus = "CANCELLED";
  session.transactionStatus = "NO_TRANSACTION";
  session.notes = params.reason || "Dibatalkan oleh Supervisor/Admin";
  const queueRow = db.dailyQueue.find(
    (q) => q.date === db.settings.operationalDate && q.employeeId === session.employeeId
  );
  if (queueRow) {
    queueRow.queueStatus = db.settings.systemStatus === "OPEN" ? "WAITING" : "FROZEN";
    queueRow.updatedAt = wib.isoWib;
  }
  appendAudit(
    db,
    params.actor,
    "CANCEL_BUDDY_SESSION",
    `Session=${session.sessionId} ACTIVE`,
    `CANCELLED (${session.notes})`,
    now
  );
  const evaluated = evaluateClosingAndRollover(db, now, params.actor);
  evaluated.db.stateVersion += 1;
  return { ok: true, db: evaluated.db, data: session };
}
function correctTransactionRecord(inputDb, params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const db = cloneDb(inputDb);
  const tx = db.transactions.find((t) => t.transactionId === params.transactionId);
  if (!tx) {
    return { ok: false, db, code: "TX_NOT_FOUND", error: "Transaksi tidak ditemukan." };
  }
  if (!Number.isFinite(params.newValue) || params.newValue <= 0) {
    return { ok: false, db, code: "INVALID_AMOUNT", error: "Nilai transaksi koreksi harus lebih dari 0." };
  }
  const prevVal = tx.transactionValue;
  tx.transactionValue = Math.round(params.newValue);
  const session = db.buddySessions.find((s) => s.sessionId === tx.sessionId);
  if (session) {
    session.transactionValue = tx.transactionValue;
  }
  const existingReport = db.dailyReports.find((r) => r.date === tx.date);
  if (existingReport) {
    const updated = buildDailyReportForDate(db, tx.date, existingReport.closingTime, existingReport.reportStatus === "FINALIZED" ? "FINALIZED" : "PENDING_RECONCILIATION");
    upsertDailyReport(db, updated);
  }
  appendAudit(
    db,
    params.actor,
    "MANUAL_TRANSACTION_CORRECTION",
    `${tx.transactionId}:${prevVal}`,
    `${tx.transactionId}:${tx.transactionValue} (${params.reason || "Koreksi Admin"})`,
    now
  );
  db.stateVersion += 1;
  return { ok: true, db, data: tx };
}
function registerSmtToQueue(inputDb, params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const { db } = evaluateClosingAndRollover(inputDb, now, params.actor);
  const wib = getWibParts(now);
  if (db.settings.systemStatus !== "OPEN") {
    return { ok: false, db, code: "STORE_CLOSING", error: "Tidak dapat menambah antrian saat status operasional CLOSING/CLOSED." };
  }
  const smt = db.smtMaster.find((s) => s.employeeId === params.employeeId && s.activeStatus === "ACTIVE");
  if (!smt) {
    return { ok: false, db, code: "SMT_NOT_FOUND", error: "SMT aktif tidak ditemukan di SMT_MASTER." };
  }
  const alreadyQueued = db.dailyQueue.find(
    (q) => q.date === db.settings.operationalDate && q.employeeId === smt.employeeId && q.queueStatus !== "OFFLINE"
  );
  if (alreadyQueued) {
    return { ok: false, db, code: "DUPLICATE_QUEUE", error: `${smt.smtName} sudah terdaftar di antrian hari ini.` };
  }
  const seq = db.nextQueueSequence++;
  const entry = {
    queueId: `Q-${db.settings.operationalDate}-${String(seq).padStart(3, "0")}`,
    date: db.settings.operationalDate,
    employeeId: smt.employeeId,
    smtName: smt.smtName,
    queueNumber: seq,
    queueStatus: "WAITING",
    createdAt: wib.isoWib,
    updatedAt: wib.isoWib
  };
  db.dailyQueue.push(entry);
  appendAudit(db, params.actor, "REGISTER_SMT_TO_QUEUE", "NONE", `${entry.employeeId}#${seq}`, now);
  db.stateVersion += 1;
  return { ok: true, db, data: entry };
}
function moveQueueEntry(inputDb, params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const db = cloneDb(inputDb);
  const wib = getWibParts(now);
  const waiting = getWaitingQueue(db);
  const idx = waiting.findIndex((q) => q.employeeId === params.employeeId);
  if (idx < 0) {
    return { ok: false, db, code: "NOT_WAITING", error: "Hanya SMT dengan status WAITING yang dapat diubah urutannya." };
  }
  if (params.direction === "TAIL") {
    const target = waiting[idx];
    const oldNum = target.queueNumber;
    target.queueNumber = db.nextQueueSequence++;
    target.updatedAt = wib.isoWib;
    appendAudit(db, params.actor, "QUEUE_MOVE_TAIL", `${target.employeeId}#${oldNum}`, `${target.employeeId}#${target.queueNumber}`, now);
  } else {
    const swapIdx = params.direction === "UP" ? idx - 1 : idx + 1;
    if (swapIdx >= 0 && swapIdx < waiting.length) {
      const a = waiting[idx];
      const b = waiting[swapIdx];
      const tempNum = a.queueNumber;
      a.queueNumber = b.queueNumber;
      b.queueNumber = tempNum;
      a.updatedAt = wib.isoWib;
      b.updatedAt = wib.isoWib;
      appendAudit(db, params.actor, `QUEUE_SWAP_${params.direction}`, `${a.employeeId}<->${b.employeeId}`, `${a.employeeId}#${a.queueNumber}`, now);
    }
  }
  const updatedWaiting = getWaitingQueue(db);
  if (updatedWaiting[0]) {
    createPromotionAnnouncement(db, updatedWaiting[0], now);
  }
  db.stateVersion += 1;
  return { ok: true, db, data: updatedWaiting };
}

// src/utils/photoUrl.ts
function normalizePhotoUrl(rawUrl) {
  const url = (rawUrl ?? "").trim();
  if (!url) return "";
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  }
  const idMatch = url.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
  if (idMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${idMatch[1]}`;
  }
  if (url.startsWith("/") || url.startsWith("https://") || url.startsWith("http://") || url.startsWith("data:image/")) {
    return url;
  }
  return "";
}
function extractSpreadsheetId(input) {
  const trimmed = input.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return "";
}

// src/server/auth.ts
import crypto from "node:crypto";
var EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString("hex");
function getSigningSecret() {
  const configured = process.env.SESSION_SECRET?.trim() || process.env.GAS_SHARED_SECRET?.trim() || process.env.ADMIN_PASSCODE?.trim();
  if (configured) return configured;
  const seed = process.env.GAS_WEBAPP_URL?.trim() || process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (seed) {
    return crypto.createHash("sha256").update(`buddy-queue::${seed}`).digest("hex");
  }
  return EPHEMERAL_SIGNING_SECRET;
}
function hashPasscode(passcode) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(passcode, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPasscodeHash(passcode, storedHash) {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}
function verifyEnvAdminPasscode(passcode) {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (!envPass) return false;
  const a = Buffer.from(passcode);
  const b = Buffer.from(envPass);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
function signAuthToken(user) {
  const now = Math.floor(Date.now() / 1e3);
  const payload = {
    ...user,
    iat: now,
    exp: now + 60 * 60 * 16
    // 16h shift
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", getSigningSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifyAuthToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac("sha256", getSigningSecret()).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (parsed.exp < Math.floor(Date.now() / 1e3)) return null;
    return parsed;
  } catch {
    return null;
  }
}
function extractBearerUser(req) {
  const rawHeader = req.headers.authorization;
  const authHeader = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return verifyAuthToken(token);
}
function sendJson(res, status, payload) {
  const json = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(json);
}
function authenticateRoles(req, res, ...allowedRoles) {
  const user = extractBearerUser(req);
  if (!user) {
    sendJson(res, 401, {
      ok: false,
      code: "UNAUTHORIZED",
      error: "Silakan login terlebih dahulu untuk melakukan aksi ini."
    });
    return null;
  }
  if (!allowedRoles.includes(user.role)) {
    sendJson(res, 403, {
      ok: false,
      code: "FORBIDDEN",
      error: `Akses ditolak untuk peran ${user.role}.`
    });
    return null;
  }
  req.authUser = user;
  return user;
}

// src/server/sheetsAdapter.ts
import crypto2 from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
var DEFAULT_SPREADSHEET_ID = "1xBeKFihVIBn1n1dhrirKCg_Kn0cyCnpc8LbupFUy46E";
var IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
var DATA_DIR = IS_SERVERLESS ? "/tmp/buddy-queue-data" : path.resolve(process.cwd(), "data");
var DATA_FILE = path.join(DATA_DIR, "buddy-queue-db.json");
var memoryEnvelopeFallback = null;
var mutexChain = Promise.resolve();
function runSerialized(fn) {
  const task = mutexChain.then(fn, fn);
  mutexChain = task.then(
    () => void 0,
    () => void 0
  );
  return task;
}
function getConfiguredSpreadsheetId() {
  const fromEnv = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (fromEnv) {
    return extractSpreadsheetId(fromEnv) || fromEnv;
  }
  return DEFAULT_SPREADSHEET_ID;
}
function getPersistenceMode() {
  if (process.env.GAS_WEBAPP_URL?.trim()) {
    return "gas_lockservice";
  }
  if (process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() && process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim()) {
    return "google_sheets";
  }
  return "local_atomic_store";
}
var hasAttemptedInitialHydration = false;
async function ensureLocalDataFile() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && parsed.db && parsed.credentials) {
      if (!isValidCoordinatePair(parsed.db.settings.storeLatitude, parsed.db.settings.storeLongitude)) {
        parsed.db.settings.storeLatitude = DEFAULT_STORE_LATITUDE;
        parsed.db.settings.storeLongitude = DEFAULT_STORE_LONGITUDE;
      }
      parsed.db.settings.checkInRadiusMeters = sanitizeRadiusMeters(
        parsed.db.settings.checkInRadiusMeters
      );
      memoryEnvelopeFallback = parsed;
      if (!hasAttemptedInitialHydration && parsed.db.buddySessions.length === 0) {
        hasAttemptedInitialHydration = true;
        const hydrated2 = await hydrateDatabaseFromGoogleSheet().catch(() => null);
        if (hydrated2?.ok) {
          parsed.db = hydrated2.db;
          await writeLocalEnvelope(parsed);
        }
      }
      return parsed;
    }
  } catch {
  }
  if (memoryEnvelopeFallback) {
    return memoryEnvelopeFallback;
  }
  const baseDb = createInitialDatabase(/* @__PURE__ */ new Date());
  hasAttemptedInitialHydration = true;
  const hydrated = await hydrateDatabaseFromGoogleSheet().catch(() => null);
  const initial = {
    db: hydrated?.ok ? hydrated.db : baseDb,
    credentials: {
      adminPasscodeHash: null,
      smtPinHashes: {}
    }
  };
  await writeLocalEnvelope(initial);
  return initial;
}
async function writeLocalEnvelope(envelope) {
  memoryEnvelopeFallback = envelope;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(envelope, null, 2), "utf8");
    await fs.rename(tmpFile, DATA_FILE);
  } catch (err) {
    console.error("Disk persistence warning (using warm memory fallback):", err instanceof Error ? err.message : err);
  }
}
var SHEET_TABS = {
  // Full Columns A–F: Employee_ID, SMT_Name, Photo_URL, Active_Status, Role, Specialty
  SMT_MASTER: ["Employee_ID", "SMT_Name", "Photo_URL", "Active_Status", "Role", "Specialty"],
  DAILY_QUEUE: ["Date", "Queue_ID", "Employee_ID", "SMT_Name", "Queue_Number", "Queue_Status", "Created_At", "Updated_At"],
  BUDDY_SESSIONS: ["Session_ID", "Date", "Employee_ID", "SMT_Name", "Entrance", "Standby_Slot", "Start_Time", "End_Time", "Duration_Seconds", "Session_Status", "Transaction_Status"],
  TRANSACTIONS: ["Transaction_ID", "Session_ID", "Date", "Employee_ID", "SMT_Name", "Transaction_Value", "Transaction_Time", "Entrance"],
  DAILY_REPORT: ["Date", "Total_SMT", "Total_Buddy", "Successful_Transactions", "No_Transactions", "Unfinished_Sessions", "Total_Sales", "Average_Duration_Seconds", "Closing_Time", "Report_Status"],
  SYSTEM_SETTINGS: ["Setting_Key", "Setting_Value"],
  AUDIT_LOG: ["Timestamp", "User", "Action", "Previous_Value", "New_Value"]
};
function parseCsvLine(line) {
  const out = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}
function parseSmtMasterRows(rows) {
  const records = [];
  const seen = /* @__PURE__ */ new Set();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const colA = (row[0] ?? "").trim();
    const colB = (row[1] ?? "").trim();
    const colC = (row[2] ?? "").trim();
    const colD = (row[3] ?? "").trim().toUpperCase();
    const colE = (row[4] ?? "").trim().toUpperCase().replace(/\s+/g, "_");
    const colF = (row[5] ?? "").trim();
    if (!colA || !colB) continue;
    if (i === 0 && /employee[_\s]?id|id/i.test(colA) && /name|nama/i.test(colB)) {
      continue;
    }
    const employeeId = colA.toUpperCase();
    if (seen.has(employeeId)) continue;
    seen.add(employeeId);
    const activeStatus = colD === "INACTIVE" || colD === "NONAKTIF" || colD === "FALSE" || colD === "OFF" ? "INACTIVE" : "ACTIVE";
    const role = colE === "LEAD_SMT" || colE === "LEAD" ? "LEAD_SMT" : colE === "SENIOR_SMT" || colE === "SENIOR" ? "SENIOR_SMT" : "SMT";
    records.push({
      employeeId,
      smtName: colB,
      photoUrl: normalizePhotoUrl(colC),
      activeStatus,
      role,
      specialty: colF || "Sales Marketing Team"
    });
  }
  return records;
}
async function pullSmtMasterFromGoogleSheet(spreadsheetIdOverride, oauthBearerToken) {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOverride || "") || getConfiguredSpreadsheetId();
  if (!spreadsheetId) {
    return { ok: false, error: "Spreadsheet ID tidak valid." };
  }
  if (oauthBearerToken) {
    try {
      const encodedId = encodeURIComponent(spreadsheetId);
      const data = await sheetsRestRequest(
        oauthBearerToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}/values/SMT_MASTER!A1:F200`
      );
      const records = parseSmtMasterRows(data.values ?? []);
      if (records.length > 0) {
        return { ok: true, source: "google_oauth", spreadsheetId, records };
      }
    } catch {
    }
  }
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  if (clientEmail && rawPrivateKey) {
    try {
      const accessToken = await getGoogleSheetsAccessToken(clientEmail, rawPrivateKey.replace(/\\n/g, "\n"));
      const encodedId = encodeURIComponent(spreadsheetId);
      const data = await sheetsRestRequest(
        accessToken,
        `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}/values/SMT_MASTER!A1:F200`
      );
      const records = parseSmtMasterRows(data.values ?? []);
      if (records.length > 0) {
        return { ok: true, source: "service_account", spreadsheetId, records };
      }
    } catch {
    }
  }
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (gasUrl) {
    try {
      const resp = await fetch(gasUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "READ_SMT_MASTER",
          secret: process.env.GAS_SHARED_SECRET ?? ""
        })
      });
      if (resp.ok) {
        const json = await resp.json().catch(() => ({}));
        if (json.ok && Array.isArray(json.rows)) {
          const records = parseSmtMasterRows(json.rows);
          if (records.length > 0) {
            return { ok: true, source: "gas_lockservice", spreadsheetId, records };
          }
        }
      }
    } catch {
    }
  }
  for (const sheetTab of ["SMT_MASTER", "SMT MASTER"]) {
    try {
      const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetTab)}&range=A1:F200`;
      const resp = await fetch(url, { redirect: "follow" });
      if (!resp.ok) continue;
      const csvText = await resp.text();
      if (!csvText.trim() || csvText.trim().startsWith("<!DOCTYPE")) continue;
      const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const rows = lines.map(parseCsvLine);
      const records = parseSmtMasterRows(rows);
      if (records.length > 0) {
        return { ok: true, source: "google_sheets_csv", spreadsheetId, records };
      }
    } catch {
    }
  }
  return {
    ok: false,
    error: "Gagal membaca sheet SMT_MASTER (kolom A\u2013F). Pastikan tab bernama SMT_MASTER dan Spreadsheet dapat diakses."
  };
}
function parseCsvTable(csvText) {
  if (!csvText.trim() || csvText.trim().startsWith("<!DOCTYPE")) return [];
  return csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(parseCsvLine);
}
function isHeaderRow(row, keyword) {
  if (!row || row.length === 0) return false;
  return keyword.test(row[0] ?? "");
}
function buildDatabaseFromTabRows(tabRows, fallbackBase) {
  const db = structuredClone(fallbackBase);
  const wib = getWibParts(/* @__PURE__ */ new Date());
  const smtRows = tabRows.SMT_MASTER ?? [];
  const parsedSmt = parseSmtMasterRows(smtRows);
  if (parsedSmt.length > 0) {
    db.smtMaster = parsedSmt;
  }
  const settingRows = tabRows.SYSTEM_SETTINGS ?? [];
  for (const row of settingRows) {
    const rawKey = (row[0] ?? "").trim();
    const rawVal = (row[1] ?? "").trim();
    if (!rawKey) continue;
    if (rawKey === "Setting_Key" && rawVal === "Setting_Value") continue;
    const key = rawKey.replace(/^Setting_Key\s+/i, "").trim();
    const val = rawVal.replace(/^Setting_Value\s+/i, "").trim();
    if (key === "store_name" && val) db.settings.storeName = val;
    if (key === "closing_time_wib" && /^\d{2}:\d{2}$/.test(val)) db.settings.closingTimeWib = val;
    if (key === "next_dispatch_index" && Number.isFinite(Number(val))) {
      db.settings.nextDispatchIndex = Math.max(0, Math.floor(Number(val)));
    }
    if (key === "system_status" && (val === "OPEN" || val === "CLOSING" || val === "CLOSED")) {
      db.settings.systemStatus = val;
    }
    if (key === "report_status" && (val === "IN_PROGRESS" || val === "FINALIZED")) {
      db.settings.reportStatus = val;
    }
    if (key === "operational_date" && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      db.settings.operationalDate = val;
    }
    if (key === "last_closing_timestamp") {
      db.settings.lastClosingTimestamp = val || null;
    }
    if (key === "store_latitude") {
      const n = Number(val);
      if (Number.isFinite(n) && n >= -90 && n <= 90) db.settings.storeLatitude = n;
    }
    if (key === "store_longitude") {
      const n = Number(val);
      if (Number.isFinite(n) && n >= -180 && n <= 180) db.settings.storeLongitude = n;
    }
    if (key === "checkin_radius_meters") {
      const n = Number(val);
      if (Number.isFinite(n)) db.settings.checkInRadiusMeters = sanitizeRadiusMeters(n);
    }
  }
  const queueRows = tabRows.DAILY_QUEUE ?? [];
  const parsedQueue = [];
  for (let i = 0; i < queueRows.length; i++) {
    const r = queueRows[i];
    if (i === 0 && isHeaderRow(r, /^date$/i)) continue;
    const date = (r[0] ?? "").trim();
    const queueId = (r[1] ?? "").trim();
    const employeeId = (r[2] ?? "").trim().toUpperCase();
    const smtName = (r[3] ?? "").trim();
    const queueNumber = Number(r[4]);
    const queueStatus = (r[5] ?? "WAITING").trim().toUpperCase();
    if (!date || !queueId || !employeeId || !Number.isFinite(queueNumber)) continue;
    parsedQueue.push({
      date,
      queueId,
      employeeId,
      smtName: smtName || employeeId,
      queueNumber,
      queueStatus: queueStatus === "BUDDY" || queueStatus === "PAUSED" || queueStatus === "FROZEN" || queueStatus === "OFFLINE" ? queueStatus : "WAITING",
      createdAt: (r[6] ?? wib.isoWib).trim(),
      updatedAt: (r[7] ?? wib.isoWib).trim()
    });
  }
  if (parsedQueue.length > 0) {
    db.dailyQueue = parsedQueue;
    const maxSeq = parsedQueue.reduce((max, q) => Math.max(max, q.queueNumber), db.nextQueueSequence - 1);
    db.nextQueueSequence = maxSeq + 1;
  }
  const normalizeEntrance = (raw, slot) => {
    if (/entrance\s*2|floor\s*2|l2/i.test(raw)) return "Gate Entrance 2, Floor 2";
    if (/entrance\s*1|floor\s*1|l1/i.test(raw)) return "Gate Entrance 1, Floor 1";
    return slot === "L2-A" ? "Gate Entrance 2, Floor 2" : "Gate Entrance 1, Floor 1";
  };
  const sessionRows = tabRows.BUDDY_SESSIONS ?? [];
  const parsedSessions = [];
  const sessionSlotMap = /* @__PURE__ */ new Map();
  for (let i = 0; i < sessionRows.length; i++) {
    const r = sessionRows[i];
    if (i === 0 && isHeaderRow(r, /^session[_\s]?id$/i)) continue;
    const sessionId = (r[0] ?? "").trim();
    const date = (r[1] ?? "").trim();
    const employeeId = (r[2] ?? "").trim().toUpperCase();
    if (!sessionId || !date || !employeeId) continue;
    const slotRaw = (r[5] ?? "L1-A").trim().toUpperCase();
    const standbySlot = slotRaw === "L1-B" || slotRaw === "L2-A" ? slotRaw : "L1-A";
    sessionSlotMap.set(sessionId, standbySlot);
    const sessionStatus = (r[9] ?? "COMPLETED").trim().toUpperCase();
    const txStatus = (r[10] ?? "PENDING").trim().toUpperCase();
    parsedSessions.push({
      sessionId,
      date,
      employeeId,
      smtName: (r[3] ?? employeeId).trim(),
      entrance: normalizeEntrance((r[4] ?? "").trim(), standbySlot),
      standbySlot,
      startTime: (r[6] ?? wib.isoWib).trim(),
      endTime: (r[7] ?? "").trim() || null,
      durationSeconds: Number.isFinite(Number(r[8])) ? Number(r[8]) : 0,
      sessionStatus: sessionStatus === "ACTIVE" || sessionStatus === "CANCELLED" || sessionStatus === "UNFINISHED" ? sessionStatus : "COMPLETED",
      transactionStatus: txStatus === "SUCCESS" || txStatus === "NO_TRANSACTION" ? txStatus : "PENDING",
      transactionValue: 0
    });
  }
  const txRows = tabRows.TRANSACTIONS ?? [];
  const parsedTx = [];
  const txValueBySession = /* @__PURE__ */ new Map();
  for (let i = 0; i < txRows.length; i++) {
    const r = txRows[i];
    if (i === 0 && isHeaderRow(r, /^transaction[_\s]?id$/i)) continue;
    const transactionId = (r[0] ?? "").trim();
    const sessionId = (r[1] ?? "").trim();
    const date = (r[2] ?? "").trim();
    const employeeId = (r[3] ?? "").trim().toUpperCase();
    const transactionValue = Number(String(r[5] ?? "0").replace(/[^\d.-]/g, ""));
    if (!transactionId || !sessionId || !employeeId || !Number.isFinite(transactionValue)) continue;
    txValueBySession.set(sessionId, (txValueBySession.get(sessionId) ?? 0) + transactionValue);
    const slotFromSession = sessionSlotMap.get(sessionId) ?? (/floor\s*2|entrance\s*2/i.test(r[7] ?? "") ? "L2-A" : "L1-A");
    parsedTx.push({
      transactionId,
      sessionId,
      date,
      employeeId,
      smtName: (r[4] ?? employeeId).trim(),
      transactionValue,
      transactionTime: (r[6] ?? wib.isoWib).trim(),
      entrance: normalizeEntrance((r[7] ?? "").trim(), slotFromSession),
      standbySlot: slotFromSession
    });
  }
  for (const s of parsedSessions) {
    s.transactionValue = txValueBySession.get(s.sessionId) ?? 0;
  }
  if (parsedSessions.length > 0) db.buddySessions = parsedSessions;
  if (parsedTx.length > 0) db.transactions = parsedTx;
  const reportRows = tabRows.DAILY_REPORT ?? [];
  const parsedReports = [];
  for (let i = 0; i < reportRows.length; i++) {
    const r = reportRows[i];
    if (i === 0 && isHeaderRow(r, /^date$/i)) continue;
    const date = (r[0] ?? "").trim();
    if (!date) continue;
    parsedReports.push({
      date,
      totalSmt: Number(r[1] ?? 0) || 0,
      totalBuddy: Number(r[2] ?? 0) || 0,
      successfulTransactions: Number(r[3] ?? 0) || 0,
      noTransactions: Number(r[4] ?? 0) || 0,
      unfinishedSessions: Number(r[5] ?? 0) || 0,
      totalSales: Number(String(r[6] ?? "0").replace(/[^\d.-]/g, "")) || 0,
      averageDurationSeconds: Number(r[7] ?? 0) || 0,
      closingTime: (r[8] ?? db.settings.closingTimeWib).trim(),
      reportStatus: (r[9] ?? "").trim().toUpperCase() === "FINALIZED" ? "FINALIZED" : "IN_PROGRESS"
    });
  }
  if (parsedReports.length > 0) db.dailyReports = parsedReports;
  const auditRows = tabRows.AUDIT_LOG ?? [];
  const parsedAudit = [];
  for (let i = 0; i < auditRows.length; i++) {
    const r = auditRows[i];
    if (i === 0 && isHeaderRow(r, /^timestamp$/i)) continue;
    const timestamp = (r[0] ?? "").trim();
    const action = (r[2] ?? "").trim();
    if (!timestamp || !action) continue;
    parsedAudit.push({
      id: `AUD-SHEET-${i}`,
      timestamp,
      user: (r[1] ?? "SYSTEM").trim(),
      action,
      previousValue: (r[3] ?? "").trim(),
      newValue: (r[4] ?? "").trim()
    });
  }
  if (parsedAudit.length > 0) db.auditLog = parsedAudit;
  db.stateVersion += 1;
  return db;
}
async function hydrateDatabaseFromGoogleSheet(spreadsheetIdOverride, oauthBearerToken) {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOverride || "") || getConfiguredSpreadsheetId();
  if (!spreadsheetId) {
    return { ok: false, error: "Spreadsheet ID tidak valid." };
  }
  const baseDb = createInitialDatabase(/* @__PURE__ */ new Date());
  const tabNames = Object.keys(SHEET_TABS);
  const tryBatchGet = async (token, source) => {
    const rangesQuery = tabNames.map((t) => `ranges=${encodeURIComponent(`${t}!A1:L500`)}`).join("&");
    const data = await sheetsRestRequest(
      token,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${rangesQuery}`
    );
    const tabRows = {};
    (data.valueRanges ?? []).forEach((vr, idx) => {
      tabRows[tabNames[idx]] = vr.values ?? [];
    });
    if ((tabRows.SMT_MASTER ?? []).length === 0) return null;
    return {
      ok: true,
      source,
      spreadsheetId,
      db: buildDatabaseFromTabRows(tabRows, baseDb)
    };
  };
  if (oauthBearerToken) {
    try {
      const res = await tryBatchGet(oauthBearerToken, "google_oauth");
      if (res) return res;
    } catch {
    }
  }
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  if (clientEmail && rawPrivateKey) {
    try {
      const accessToken = await getGoogleSheetsAccessToken(clientEmail, rawPrivateKey.replace(/\\n/g, "\n"));
      const res = await tryBatchGet(accessToken, "service_account");
      if (res) return res;
    } catch {
    }
  }
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (gasUrl) {
    try {
      const resp = await fetch(gasUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "READ_ALL", secret: process.env.GAS_SHARED_SECRET ?? "" })
      });
      if (resp.ok) {
        const json = await resp.json().catch(() => ({}));
        if (json.ok && json.data && Array.isArray(json.data.SMT_MASTER) && json.data.SMT_MASTER.length > 0) {
          return {
            ok: true,
            source: "gas_lockservice",
            spreadsheetId,
            db: buildDatabaseFromTabRows(json.data, baseDb)
          };
        }
      }
    } catch {
    }
  }
  try {
    const entries = await Promise.all(
      tabNames.map(async (tab) => {
        const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
        const resp = await fetch(url, { redirect: "follow" });
        if (!resp.ok) return [tab, []];
        const text = await resp.text();
        return [tab, parseCsvTable(text)];
      })
    );
    const tabRows = Object.fromEntries(entries);
    if ((tabRows.SMT_MASTER ?? []).length > 0) {
      return {
        ok: true,
        source: "google_sheets_csv",
        spreadsheetId,
        db: buildDatabaseFromTabRows(tabRows, baseDb)
      };
    }
  } catch {
  }
  return {
    ok: false,
    error: "Gagal memuat seluruh data dari Google Sheets. Pastikan Spreadsheet bisa diakses."
  };
}
var cachedGoogleToken = null;
async function getGoogleSheetsAccessToken(clientEmail, privateKeyPem) {
  if (cachedGoogleToken && Date.now() < cachedGoogleToken.expiresAtMs) {
    return cachedGoogleToken.token;
  }
  const nowSec = Math.floor(Date.now() / 1e3);
  const headerB64 = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claimB64 = Buffer.from(
    JSON.stringify({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      exp: nowSec + 3600,
      iat: nowSec
    })
  ).toString("base64url");
  const signingInput = `${headerB64}.${claimB64}`;
  const signature = crypto2.createSign("RSA-SHA256").update(signingInput).end().sign(privateKeyPem, "base64url");
  const jwt = `${signingInput}.${signature}`;
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt
    }).toString()
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Google OAuth token exchange failed (${resp.status}): ${errText}`);
  }
  const data = await resp.json();
  if (!data.access_token) {
    throw new Error("Google OAuth response missing access_token");
  }
  const ttlMs = Math.max(60, (data.expires_in ?? 3600) - 90) * 1e3;
  cachedGoogleToken = {
    token: data.access_token,
    expiresAtMs: Date.now() + ttlMs
  };
  return data.access_token;
}
async function sheetsRestRequest(accessToken, url, init = {}) {
  const resp = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: init.body !== void 0 ? JSON.stringify(init.body) : void 0
  });
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => "");
    throw new Error(`Sheets API HTTP ${resp.status}: ${errBody.slice(0, 240)}`);
  }
  return await resp.json();
}
async function syncToGoogleSheets(db) {
  const spreadsheetId = getConfiguredSpreadsheetId();
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  if (!spreadsheetId || !clientEmail || !rawPrivateKey) return;
  const privateKey = rawPrivateKey.replace(/\\n/g, "\n");
  const accessToken = await getGoogleSheetsAccessToken(clientEmail, privateKey);
  await syncToGoogleSheetsWithToken(db, accessToken, spreadsheetId);
}
async function pushSnapshotWithOAuthToken(db, oauthBearerToken, spreadsheetUrlOrId) {
  const spreadsheetId = extractSpreadsheetId(spreadsheetUrlOrId || "") || getConfiguredSpreadsheetId();
  if (!spreadsheetId) {
    throw new Error("Spreadsheet ID tidak valid.");
  }
  await syncToGoogleSheetsWithToken(db, oauthBearerToken, spreadsheetId);
  return { spreadsheetId, updatedTabs: Object.keys(SHEET_TABS) };
}
async function syncToGoogleSheetsWithToken(db, accessToken, spreadsheetId) {
  const encodedId = encodeURIComponent(spreadsheetId);
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodedId}`;
  const meta = await sheetsRestRequest(
    accessToken,
    `${baseUrl}?fields=sheets.properties.title`
  );
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean)
  );
  const missingTitles = Object.keys(SHEET_TABS).filter((title) => !existingTitles.has(title));
  if (missingTitles.length > 0) {
    await sheetsRestRequest(accessToken, `${baseUrl}:batchUpdate`, {
      method: "POST",
      body: {
        requests: missingTitles.map((title) => ({ addSheet: { properties: { title } } }))
      }
    });
  }
  const dataUpdates = [
    {
      range: "SMT_MASTER!A1:F200",
      values: [
        SHEET_TABS.SMT_MASTER,
        ...db.smtMaster.map((s) => [
          s.employeeId,
          s.smtName,
          s.photoUrl || "",
          s.activeStatus,
          s.role,
          s.specialty || ""
        ])
      ]
    },
    {
      range: "DAILY_QUEUE!A1",
      values: [
        SHEET_TABS.DAILY_QUEUE,
        ...db.dailyQueue.map((q) => [
          q.date,
          q.queueId,
          q.employeeId,
          q.smtName,
          q.queueNumber,
          q.queueStatus,
          q.createdAt,
          q.updatedAt
        ])
      ]
    },
    {
      range: "BUDDY_SESSIONS!A1",
      values: [
        SHEET_TABS.BUDDY_SESSIONS,
        ...db.buddySessions.map((b) => [
          b.sessionId,
          b.date,
          b.employeeId,
          b.smtName,
          b.entrance,
          b.standbySlot,
          b.startTime,
          b.endTime ?? "",
          b.durationSeconds,
          b.sessionStatus,
          b.transactionStatus
        ])
      ]
    },
    {
      range: "TRANSACTIONS!A1",
      values: [
        SHEET_TABS.TRANSACTIONS,
        ...db.transactions.map((t) => [
          t.transactionId,
          t.sessionId,
          t.date,
          t.employeeId,
          t.smtName,
          t.transactionValue,
          t.transactionTime,
          t.entrance
        ])
      ]
    },
    {
      range: "DAILY_REPORT!A1",
      values: [
        SHEET_TABS.DAILY_REPORT,
        ...db.dailyReports.map((r) => [
          r.date,
          r.totalSmt,
          r.totalBuddy,
          r.successfulTransactions,
          r.noTransactions,
          r.unfinishedSessions,
          r.totalSales,
          r.averageDurationSeconds,
          r.closingTime,
          r.reportStatus
        ])
      ]
    },
    {
      range: "SYSTEM_SETTINGS!A1",
      values: [
        SHEET_TABS.SYSTEM_SETTINGS,
        ["store_name", db.settings.storeName],
        ["closing_time_wib", db.settings.closingTimeWib],
        ["next_dispatch_index", String(db.settings.nextDispatchIndex)],
        ["system_status", db.settings.systemStatus],
        ["report_status", db.settings.reportStatus],
        ["operational_date", db.settings.operationalDate],
        ["last_closing_timestamp", db.settings.lastClosingTimestamp ?? ""],
        ["store_latitude", String(db.settings.storeLatitude)],
        ["store_longitude", String(db.settings.storeLongitude)],
        ["checkin_radius_meters", String(db.settings.checkInRadiusMeters)]
      ]
    },
    {
      range: "AUDIT_LOG!A1",
      values: [
        SHEET_TABS.AUDIT_LOG,
        ...db.auditLog.slice(0, 200).map((a) => [a.timestamp, a.user, a.action, a.previousValue, a.newValue])
      ]
    }
  ];
  await sheetsRestRequest(accessToken, `${baseUrl}/values:batchClear`, {
    method: "POST",
    body: {
      ranges: Object.keys(SHEET_TABS).map((tab) => `${tab}!A:Z`)
    }
  });
  await sheetsRestRequest(accessToken, `${baseUrl}/values:batchUpdate`, {
    method: "POST",
    body: {
      valueInputOption: "USER_ENTERED",
      data: dataUpdates
    }
  });
}
async function syncToGasLockService(db) {
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (!gasUrl) return;
  const parsedUrl = new URL(gasUrl);
  if (parsedUrl.protocol !== "https:") {
    throw new Error("GAS_WEBAPP_URL must use HTTPS");
  }
  const resp = await fetch(gasUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "SYNC_SNAPSHOT",
      secret: process.env.GAS_SHARED_SECRET ?? "",
      db
    })
  });
  if (!resp.ok) {
    throw new Error(`GAS LockService HTTP ${resp.status}`);
  }
}
async function readEnvelope() {
  return runSerialized(async () => {
    const env = await ensureLocalDataFile();
    const evaluated = evaluateClosingAndRollover(env.db, /* @__PURE__ */ new Date(), "SYSTEM_CLOCK");
    if (evaluated.changed) {
      env.db = evaluated.db;
      await writeLocalEnvelope(env);
      await replicateExternally(env.db);
    }
    return env;
  });
}
async function replicateExternally(db) {
  const mode = getPersistenceMode();
  if (mode === "gas_lockservice") {
    await syncToGasLockService(db).catch((err) => {
      console.error("GAS LockService sync error:", err instanceof Error ? err.message : err);
    });
  } else if (mode === "google_sheets") {
    await syncToGoogleSheets(db).catch((err) => {
      console.error("Google Sheets API sync error:", err instanceof Error ? err.message : err);
    });
  }
}
async function mutateEnvelope(mutator) {
  return runSerialized(async () => {
    const current = await ensureLocalDataFile();
    const { envelope, result, changed } = await mutator(current);
    if (changed) {
      await writeLocalEnvelope(envelope);
      await replicateExternally(envelope.db);
    }
    return result;
  });
}

// src/server/ttsStudio.ts
var import_node_edge_tts = __toESM(require_edge_tts(), 1);
var EDGE_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";
var CARTESIA_API_BASE = "https://api.cartesia.ai";
var CARTESIA_API_VERSION = "2026-08-14";
var DEFAULT_CARTESIA_MODEL = "sonic-3.6";
function resolveStudioVoice(rawVoice) {
  const normalized = (rawVoice || "").trim().toLowerCase();
  if (normalized === "cartesia-galang" || normalized === "galang" || normalized === "galangid") {
    return "cartesia-galang";
  }
  if (normalized === "cartesia-siti" || normalized === "siti" || normalized === "sitiid") {
    return "cartesia-siti";
  }
  if (normalized === "id-id-ardineural" || normalized === "ardi" || normalized === "puck" || normalized === "charon" || normalized === "fenrir") {
    return "id-ID-ArdiNeural";
  }
  return "id-ID-GadisNeural";
}
var ttsAudioCache = /* @__PURE__ */ new Map();
var cartesiaVoiceUuidCache = /* @__PURE__ */ new Map();
var MAX_CACHE_ENTRIES = 250;
async function synthesizeViaEdgeOnce(text, voice) {
  const tts = new import_node_edge_tts.EdgeTTS({
    voice,
    lang: "id-ID",
    outputFormat: EDGE_OUTPUT_FORMAT,
    rate: "-4%",
    pitch: "+0Hz",
    timeout: 12e3
  });
  const chunks = [];
  for await (const chunk of tts.streamAudio(text)) {
    if (Buffer.isBuffer(chunk)) {
      chunks.push(chunk);
    }
  }
  const mp3 = Buffer.concat(chunks);
  if (mp3.length === 0) {
    throw new Error("Microsoft Edge TTS tidak mengembalikan data audio MP3.");
  }
  return mp3;
}
function getCartesiaHeaders(apiKey, includeJsonContentType = false) {
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "X-API-Key": apiKey,
    "Cartesia-Version": CARTESIA_API_VERSION
  };
  if (includeJsonContentType) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}
async function resolveCartesiaVoiceUuid(target, apiKey) {
  const envOverride = target === "galang" ? process.env.CARTESIA_VOICE_GALANG_ID?.trim() : process.env.CARTESIA_VOICE_SITI_ID?.trim();
  if (envOverride) {
    cartesiaVoiceUuidCache.set(target, envOverride);
    return envOverride;
  }
  const cached = cartesiaVoiceUuidCache.get(target);
  if (cached) return cached;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8e3);
  try {
    const url = new URL(`${CARTESIA_API_BASE}/voices`);
    url.searchParams.set("limit", "100");
    url.searchParams.set("q", target);
    const resp = await fetch(url.toString(), {
      method: "GET",
      headers: getCartesiaHeaders(apiKey),
      signal: controller.signal
    });
    if (!resp.ok) {
      const allResp = await fetch(`${CARTESIA_API_BASE}/voices`, {
        method: "GET",
        headers: getCartesiaHeaders(apiKey),
        signal: controller.signal
      });
      if (!allResp.ok) {
        const errBody = await allResp.text().catch(() => "");
        throw new Error(
          `Gagal mengambil daftar suara Cartesia (${allResp.status}): ${errBody.slice(0, 140)}`
        );
      }
      const rawAll = await allResp.json();
      const allList = Array.isArray(rawAll) ? rawAll : Array.isArray(rawAll.data) ? rawAll.data : [];
      const foundAll = pickCartesiaVoiceMatch(allList, target);
      if (foundAll) {
        cartesiaVoiceUuidCache.set(target, foundAll);
        return foundAll;
      }
      throw new Error(
        `Suara Cartesia "${target}" tidak ditemukan di library akun Anda. Isi CARTESIA_VOICE_${target.toUpperCase()}_ID di env server jika memakai ID khusus.`
      );
    }
    const raw = await resp.json();
    const list = Array.isArray(raw) ? raw : Array.isArray(raw.data) ? raw.data : [];
    const matched = pickCartesiaVoiceMatch(list, target);
    if (!matched) {
      throw new Error(
        `Suara Cartesia "${target}" tidak ditemukan. Isi CARTESIA_VOICE_${target.toUpperCase()}_ID di env server.`
      );
    }
    cartesiaVoiceUuidCache.set(target, matched);
    return matched;
  } finally {
    clearTimeout(timer);
  }
}
function pickCartesiaVoiceMatch(list, target) {
  const exactIndonesian = list.find((v) => {
    const name = (v.name || "").toLowerCase();
    const lang = (v.language || "").toLowerCase();
    return Boolean(v.id) && lang.startsWith("id") && name.includes(target);
  });
  if (exactIndonesian?.id) return exactIndonesian.id;
  const byName = list.find((v) => {
    const name = (v.name || "").toLowerCase();
    return Boolean(v.id) && name.includes(target);
  });
  return byName?.id ?? null;
}
async function synthesizeViaCartesiaOnce(text, target, apiKey) {
  const voiceId = await resolveCartesiaVoiceUuid(target, apiKey);
  const modelId = process.env.CARTESIA_MODEL_ID?.trim() || DEFAULT_CARTESIA_MODEL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12e3);
  try {
    const resp = await fetch(`${CARTESIA_API_BASE}/tts/bytes`, {
      method: "POST",
      headers: getCartesiaHeaders(apiKey, true),
      body: JSON.stringify({
        model_id: modelId,
        transcript: text,
        language: "id",
        voice: {
          mode: "id",
          id: voiceId
        },
        output_format: {
          container: "mp3",
          encoding: "mp3",
          sample_rate: 44100
        }
      }),
      signal: controller.signal
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`Cartesia Sonic error (${resp.status}): ${errText.slice(0, 180)}`);
    }
    const arrayBuf = await resp.arrayBuffer();
    const mp3 = Buffer.from(arrayBuf);
    if (mp3.length === 0) {
      throw new Error("Cartesia Sonic tidak mengembalikan data audio MP3.");
    }
    return mp3;
  } finally {
    clearTimeout(timer);
  }
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function synthesizeVoiceStudioAnnouncement(params) {
  const normalizedText = normalizeAnnouncementScript(params.text).slice(0, 320);
  if (!normalizedText) {
    return { ok: false, status: 400, error: "Teks pengumuman tidak boleh kosong." };
  }
  const voiceUsed = resolveStudioVoice(params.voice);
  const provider = voiceUsed === "cartesia-galang" || voiceUsed === "cartesia-siti" ? "cartesia-sonic" : "edge-tts";
  const cacheKey = `${provider}::${voiceUsed}::mp3::${normalizedText}`;
  const hit = ttsAudioCache.get(cacheKey);
  if (hit) {
    return {
      ok: true,
      audioBuffer: hit.audioBuffer,
      mimeType: hit.mimeType,
      cached: true,
      voiceUsed: hit.voiceUsed,
      provider: hit.provider
    };
  }
  if (provider === "cartesia-sonic") {
    const apiKey = process.env.CARTESIA_API_KEY?.trim();
    if (!apiKey) {
      const label = voiceUsed === "cartesia-galang" ? "Galang" : "Siti";
      return {
        ok: false,
        status: 503,
        error: `CARTESIA_API_KEY belum diatur di server/Vercel untuk suara ${label} (Cartesia Sonic). Gunakan Gadis atau Ardi (Edge TTS) yang langsung aktif tanpa API key.`
      };
    }
    const target = voiceUsed === "cartesia-galang" ? "galang" : "siti";
    let lastError2 = "Gagal menghasilkan audio Cartesia Sonic.";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const audioBuffer = await synthesizeViaCartesiaOnce(normalizedText, target, apiKey);
        if (ttsAudioCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = ttsAudioCache.keys().next().value;
          if (oldestKey) ttsAudioCache.delete(oldestKey);
        }
        ttsAudioCache.set(cacheKey, {
          audioBuffer,
          mimeType: "audio/mpeg",
          voiceUsed,
          provider
        });
        return {
          ok: true,
          audioBuffer,
          mimeType: "audio/mpeg",
          cached: false,
          voiceUsed,
          provider
        };
      } catch (err) {
        lastError2 = err instanceof Error && err.message ? err.message : lastError2;
        if (/401|403|tidak ditemukan/i.test(lastError2)) {
          return { ok: false, status: 502, error: lastError2 };
        }
        if (attempt === 0) await sleep(250);
      }
    }
    return { ok: false, status: 502, error: lastError2 };
  }
  const edgeVoice = voiceUsed === "id-ID-ArdiNeural" ? "id-ID-ArdiNeural" : "id-ID-GadisNeural";
  let lastError = "Gagal menghasilkan audio Microsoft Edge TTS.";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const audioBuffer = await synthesizeViaEdgeOnce(normalizedText, edgeVoice);
      if (ttsAudioCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = ttsAudioCache.keys().next().value;
        if (oldestKey) ttsAudioCache.delete(oldestKey);
      }
      ttsAudioCache.set(cacheKey, {
        audioBuffer,
        mimeType: "audio/mpeg",
        voiceUsed,
        provider
      });
      return {
        ok: true,
        audioBuffer,
        mimeType: "audio/mpeg",
        cached: false,
        voiceUsed,
        provider
      };
    } catch (err) {
      lastError = err instanceof Error && err.message ? err.message : lastError;
      if (attempt === 0) {
        await sleep(250);
      }
    }
  }
  return {
    ok: false,
    status: 502,
    error: `Koneksi Microsoft Edge TTS bermasalah: ${lastError}`
  };
}

// src/server/xlsxGenerator.ts
import zlib from "node:zlib";
function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function columnLetter(colIndexZeroBased) {
  let n = colIndexZeroBased + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
function buildWorksheetXml(rows) {
  const rowXml = rows.map((row, rIdx) => {
    const rNum = rIdx + 1;
    const cells = row.map((cell, cIdx) => {
      const ref = `${columnLetter(cIdx)}${rNum}`;
      const styleAttr = rNum === 1 ? ' s="1"' : "";
      if (typeof cell === "number" && Number.isFinite(cell)) {
        return `<c r="${ref}"${styleAttr}><v>${cell}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(String(cell ?? ""))}</t></is></c>`;
    }).join("");
    return `<row r="${rNum}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><sheetData>${rowXml}</sheetData></worksheet>`;
}
var CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();
function crc32Buffer(buf) {
  let crc = 4294967295;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 255] ^ crc >>> 8;
  }
  return (crc ^ 4294967295) >>> 0;
}
function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed);
    const crc = crc32Buffer(uncompressed);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(67324752, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(21537, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(33639248, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(21537, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(uncompressed.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }
  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(101010256, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralDir, eocd]);
}
function generateBuddyQueueXlsx(db) {
  const sheets = [
    {
      name: "SMT_MASTER",
      rows: [
        ["Employee_ID", "SMT_Name", "Photo_URL", "Active_Status", "Role", "Specialty"],
        ...db.smtMaster.map((s) => [
          s.employeeId,
          s.smtName,
          s.photoUrl || "",
          s.activeStatus,
          s.role,
          s.specialty || ""
        ])
      ]
    },
    {
      name: "DAILY_QUEUE",
      rows: [
        ["Date", "Queue_ID", "Employee_ID", "SMT_Name", "Queue_Number", "Queue_Status", "Created_At", "Updated_At"],
        ...db.dailyQueue.map((q) => [
          q.date,
          q.queueId,
          q.employeeId,
          q.smtName,
          q.queueNumber,
          q.queueStatus,
          q.createdAt,
          q.updatedAt
        ])
      ]
    },
    {
      name: "BUDDY_SESSIONS",
      rows: [
        [
          "Session_ID",
          "Date",
          "Employee_ID",
          "SMT_Name",
          "Entrance",
          "Standby_Slot",
          "Start_Time",
          "End_Time",
          "Duration_Seconds",
          "Session_Status",
          "Transaction_Status"
        ],
        ...db.buddySessions.map((b) => [
          b.sessionId,
          b.date,
          b.employeeId,
          b.smtName,
          b.entrance,
          b.standbySlot,
          b.startTime,
          b.endTime ?? "",
          b.durationSeconds,
          b.sessionStatus,
          b.transactionStatus
        ])
      ]
    },
    {
      name: "TRANSACTIONS",
      rows: [
        [
          "Transaction_ID",
          "Session_ID",
          "Date",
          "Employee_ID",
          "SMT_Name",
          "Transaction_Value",
          "Transaction_Time",
          "Entrance"
        ],
        ...db.transactions.map((t) => [
          t.transactionId,
          t.sessionId,
          t.date,
          t.employeeId,
          t.smtName,
          t.transactionValue,
          t.transactionTime,
          t.entrance
        ])
      ]
    },
    {
      name: "DAILY_REPORT",
      rows: [
        [
          "Date",
          "Total_SMT",
          "Total_Buddy",
          "Successful_Transactions",
          "No_Transactions",
          "Unfinished_Sessions",
          "Total_Sales",
          "Average_Duration_Seconds",
          "Closing_Time",
          "Report_Status"
        ],
        ...db.dailyReports.map((r) => [
          r.date,
          r.totalSmt,
          r.totalBuddy,
          r.successfulTransactions,
          r.noTransactions,
          r.unfinishedSessions,
          r.totalSales,
          r.averageDurationSeconds,
          r.closingTime,
          r.reportStatus
        ])
      ]
    },
    {
      name: "SYSTEM_SETTINGS",
      rows: [
        ["Setting_Key", "Setting_Value"],
        ["store_name", db.settings.storeName],
        ["closing_time_wib", db.settings.closingTimeWib],
        ["next_dispatch_index", String(db.settings.nextDispatchIndex)],
        ["system_status", db.settings.systemStatus],
        ["report_status", db.settings.reportStatus],
        ["operational_date", db.settings.operationalDate],
        ["last_closing_timestamp", db.settings.lastClosingTimestamp ?? ""]
      ]
    },
    {
      name: "AUDIT_LOG",
      rows: [
        ["Timestamp", "User", "Action", "Previous_Value", "New_Value"],
        ...db.auditLog.slice(0, 200).map((a) => [a.timestamp, a.user, a.action, a.previousValue, a.newValue])
      ]
    }
  ];
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map(
    (_s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ).join("") + "</Types>";
  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + "</sheets></workbook>";
  const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map(
    (_s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
  ).join("") + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFEADBBF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF233A2B"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>';
  const zipEntries = [
    { name: "[Content_Types].xml", data: Buffer.from(contentTypes, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(rootRels, "utf8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbookXml, "utf8") },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(workbookRels, "utf8") },
    { name: "xl/styles.xml", data: Buffer.from(stylesXml, "utf8") },
    ...sheets.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: Buffer.from(buildWorksheetXml(s.rows), "utf8")
    }))
  ];
  return buildZipBuffer(zipEntries);
}

// src/server/app.ts
var MAX_BODY_BYTES = 1024 * 1024;
async function readJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === "string") {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      const parsed = JSON.parse(req.body.toString("utf8"));
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Ukuran body request melebihi batas 1MB."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === "object" ? parsed : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", (err) => reject(err));
  });
}
async function resolveGasCodeText() {
  const candidates = [path2.resolve(process.cwd(), "gas", "Code.gs")];
  try {
    const currentDir = path2.dirname(fileURLToPath(import.meta.url));
    candidates.push(path2.resolve(currentDir, "../../gas/Code.gs"));
    candidates.push(path2.resolve(currentDir, "../gas/Code.gs"));
  } catch {
  }
  for (const candidate of candidates) {
    try {
      return await fs2.readFile(candidate, "utf8");
    } catch {
    }
  }
  return null;
}
function buildPublicSnapshot(db, includeAudit) {
  const now = /* @__PURE__ */ new Date();
  const wib = getWibParts(now);
  const opDate = db.settings.operationalDate;
  const waitingQueue = getWaitingQueue(db);
  const pausedQueue = db.dailyQueue.filter((q) => q.date === opDate && q.queueStatus === "PAUSED").sort((a, b) => a.queueNumber - b.queueNumber);
  const frozenQueue = db.dailyQueue.filter((q) => q.date === opDate && q.queueStatus === "FROZEN").sort((a, b) => a.queueNumber - b.queueNumber);
  const activeSessions = getActiveSessions(db, opDate);
  const todaySessions = db.buddySessions.filter((s) => s.date === opDate);
  const todayTransactions = db.transactions.filter((t) => t.date === opDate);
  return {
    settings: db.settings,
    smtMaster: db.smtMaster,
    waitingQueue,
    pausedQueue,
    frozenQueue,
    activeSessions,
    todaySessions,
    todayTransactions,
    allTransactions: db.transactions,
    allSessions: db.buddySessions,
    dailyReports: db.dailyReports,
    auditLog: includeAudit ? db.auditLog : [],
    latestAnnouncement: db.announcements[0] ?? null,
    serverTimeWib: wib.time,
    serverDateWib: wib.date,
    isClosingTimePassed: isPastClosingWib(now, db.settings.closingTimeWib),
    stateVersion: db.stateVersion,
    persistenceMode: getPersistenceMode()
  };
}
function createApiHandler() {
  return async (rawReq, res) => {
    const req = rawReq;
    try {
      const method = (req.method || "GET").toUpperCase();
      const rawUrl = req.url || "/";
      const parsedUrl = new URL(rawUrl, "http://localhost");
      const pathname = parsedUrl.pathname.replace(/\/+$/, "") || "/";
      if (method === "OPTIONS") {
        res.statusCode = 204;
        res.end();
        return;
      }
      if (method === "GET" && pathname === "/api/health") {
        const wib = getWibParts(/* @__PURE__ */ new Date());
        sendJson(res, 200, {
          ok: true,
          store: "Informa Cilegon Center Mall",
          timezone: "Asia/Jakarta",
          serverTimeWib: wib.isoWib,
          persistenceMode: getPersistenceMode(),
          spreadsheetId: getConfiguredSpreadsheetId()
        });
        return;
      }
      if (method === "POST" && pathname === "/api/tts") {
        const body = await readJsonBody(req);
        const text = typeof body.text === "string" ? body.text : "";
        const voice = typeof body.voice === "string" && body.voice.trim() ? body.voice.trim() : "id-ID-GadisNeural";
        const result = await synthesizeVoiceStudioAnnouncement({ text, voice });
        if (!result.ok) {
          sendJson(res, result.status, { ok: false, error: result.error });
          return;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "audio/mpeg");
        res.setHeader("Content-Length", String(result.audioBuffer.length));
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.setHeader("X-TTS-Provider", result.provider);
        res.setHeader("X-TTS-Voice", result.voiceUsed);
        res.setHeader("X-TTS-Cache", result.cached ? "HIT" : "MISS");
        res.end(result.audioBuffer);
        return;
      }
      if (method === "GET" && pathname === "/api/auth/status") {
        const env = await readEnvelope();
        const user = extractBearerUser(req);
        const hasEnvAdmin = Boolean(process.env.ADMIN_PASSCODE?.trim());
        const adminClaimed = hasEnvAdmin || Boolean(env.credentials.adminPasscodeHash);
        sendJson(res, 200, {
          ok: true,
          adminClaimed,
          hasEnvAdmin,
          claimedSmtIds: Object.keys(env.credentials.smtPinHashes),
          user: user ? { role: user.role, displayName: user.displayName, employeeId: user.employeeId } : { role: "DISPLAY", displayName: "Public 3D Display" }
        });
        return;
      }
      if (method === "POST" && pathname === "/api/auth/claim-admin") {
        const body = await readJsonBody(req);
        const passcode = typeof body.passcode === "string" ? body.passcode.trim() : "";
        if (passcode.length < 4) {
          sendJson(res, 400, { ok: false, error: "Passcode Admin minimal 4 karakter." });
          return;
        }
        if (process.env.ADMIN_PASSCODE?.trim()) {
          sendJson(res, 403, {
            ok: false,
            error: "Admin passcode sudah dikonfigurasi di server environment."
          });
          return;
        }
        const result = await mutateEnvelope(async (env) => {
          if (env.credentials.adminPasscodeHash) {
            return {
              envelope: env,
              changed: false,
              result: { ok: false, error: "Admin passcode sudah diklaim sebelumnya." }
            };
          }
          env.credentials.adminPasscodeHash = hashPasscode(passcode);
          const token = signAuthToken({ role: "ADMIN", displayName: "Store Supervisor / Admin" });
          return {
            envelope: env,
            changed: true,
            result: {
              ok: true,
              token,
              user: { role: "ADMIN", displayName: "Store Supervisor / Admin" }
            }
          };
        });
        sendJson(res, result.ok ? 200 : 409, result);
        return;
      }
      if (method === "POST" && pathname === "/api/auth/login") {
        const body = await readJsonBody(req);
        const role = body.role;
        const passcode = typeof body.passcode === "string" ? body.passcode.trim() : "";
        const employeeId = typeof body.employeeId === "string" ? body.employeeId.trim() : "";
        if (role === "DISPLAY") {
          const token = signAuthToken({ role: "DISPLAY", displayName: "Public 3D Display" });
          sendJson(res, 200, {
            ok: true,
            token,
            user: { role: "DISPLAY", displayName: "Public 3D Display" }
          });
          return;
        }
        const env = await readEnvelope();
        if (role === "ADMIN") {
          const hasEnv = Boolean(process.env.ADMIN_PASSCODE?.trim());
          const valid = hasEnv ? verifyEnvAdminPasscode(passcode) : Boolean(
            env.credentials.adminPasscodeHash && verifyPasscodeHash(passcode, env.credentials.adminPasscodeHash)
          );
          if (!valid) {
            sendJson(res, 401, { ok: false, error: "Passcode Admin tidak valid." });
            return;
          }
          const token = signAuthToken({ role: "ADMIN", displayName: "Store Supervisor / Admin" });
          sendJson(res, 200, {
            ok: true,
            token,
            user: { role: "ADMIN", displayName: "Store Supervisor / Admin" }
          });
          return;
        }
        if (role === "SMT") {
          const normalizedEmpId = employeeId.toUpperCase();
          const smt = env.db.smtMaster.find(
            (s) => s.employeeId === normalizedEmpId && s.activeStatus === "ACTIVE"
          );
          if (!smt) {
            sendJson(res, 404, { ok: false, error: "SMT tidak ditemukan atau tidak aktif." });
            return;
          }
          if (passcode.length < 4) {
            sendJson(res, 400, { ok: false, error: "PIN SMT minimal 4 karakter." });
            return;
          }
          const latitude = Number(body.latitude);
          const longitude = Number(body.longitude);
          const accuracyMeters = body.accuracyMeters !== void 0 && Number.isFinite(Number(body.accuracyMeters)) ? Math.round(Number(body.accuracyMeters)) : void 0;
          const geo = evaluateStoreGeofence(
            latitude,
            longitude,
            env.db.settings.storeLatitude,
            env.db.settings.storeLongitude,
            env.db.settings.checkInRadiusMeters
          );
          if (!geo.validCoordinates) {
            sendJson(res, 400, {
              ok: false,
              code: "GPS_REQUIRED",
              error: `Absensi GPS wajib aktif saat login SMT di area ${env.db.settings.storeName}. Klik "Ambil Lokasi GPS" lalu coba masuk lagi.`
            });
            return;
          }
          if (!geo.withinRadius) {
            sendJson(res, 403, {
              ok: false,
              code: "OUT_OF_RANGE",
              distanceMeters: geo.distanceMeters,
              radiusMeters: geo.radiusMeters,
              error: `Login & absensi ditolak: jarak Anda ${geo.distanceMeters} m dari ${env.db.settings.storeName} (batas radius ${geo.radiusMeters} m).`
            });
            return;
          }
          const loginOut = await mutateEnvelope(async (curr) => {
            const existingHash = curr.credentials.smtPinHashes[smt.employeeId];
            if (!existingHash) {
              curr.credentials.smtPinHashes[smt.employeeId] = hashPasscode(passcode);
            } else if (!verifyPasscodeHash(passcode, existingHash)) {
              return {
                envelope: curr,
                changed: false,
                result: { ok: false, status: 401, error: "PIN SMT tidak valid." }
              };
            }
            const wib = getWibParts(/* @__PURE__ */ new Date());
            const opDate = curr.db.settings.operationalDate;
            const existingQueue = curr.db.dailyQueue.find(
              (q) => q.date === opDate && q.employeeId === smt.employeeId && q.queueStatus !== "OFFLINE"
            );
            const accNote = accuracyMeters !== void 0 ? `\xB1${accuracyMeters}m` : "n/a";
            const coordText = `${latitude.toFixed(6)},${longitude.toFixed(6)} (${geo.distanceMeters}m/${geo.radiusMeters}m, acc=${accNote})`;
            if (existingQueue) {
              curr.db.auditLog.unshift({
                id: `AUD-${Date.now()}-LGN`,
                timestamp: wib.isoWib,
                user: smt.employeeId,
                action: "GPS_LOGIN_CHECKIN_VERIFIED",
                previousValue: `Status=${existingQueue.queueStatus}`,
                newValue: `${smt.employeeId} login & terverifikasi di lokasi ${coordText}`
              });
              curr.db.stateVersion += 1;
              return {
                envelope: curr,
                changed: true,
                result: {
                  ok: true,
                  alreadyQueued: true,
                  distanceMeters: geo.distanceMeters,
                  radiusMeters: geo.radiusMeters,
                  checkInMessage: `Login berhasil (${geo.distanceMeters} m dari toko). Anda sudah terdaftar di antrian (${existingQueue.queueStatus}).`,
                  db: curr.db
                }
              };
            }
            const mutation = registerSmtToQueue(curr.db, {
              employeeId: smt.employeeId,
              actor: `GPS_LOGIN:${smt.employeeId}`
            });
            if (!mutation.ok || !mutation.data) {
              return {
                envelope: curr,
                changed: !existingHash,
                result: {
                  ok: true,
                  alreadyQueued: false,
                  distanceMeters: geo.distanceMeters,
                  radiusMeters: geo.radiusMeters,
                  checkInMessage: `Login berhasil (${geo.distanceMeters} m dari toko). ${mutation.error || "Antrian belum dapat ditambahkan."}`,
                  db: curr.db
                }
              };
            }
            mutation.db.auditLog.unshift({
              id: `AUD-${Date.now()}-LGN`,
              timestamp: wib.isoWib,
              user: smt.employeeId,
              action: "GPS_LOGIN_CHECKIN_REGISTERED",
              previousValue: "UNREGISTERED",
              newValue: `${smt.employeeId}#${mutation.data.queueNumber} @ ${coordText}`
            });
            curr.db = mutation.db;
            return {
              envelope: curr,
              changed: true,
              result: {
                ok: true,
                alreadyQueued: false,
                distanceMeters: geo.distanceMeters,
                radiusMeters: geo.radiusMeters,
                checkInMessage: `Login & absen GPS berhasil (${geo.distanceMeters} m). Anda otomatis masuk antrian #${mutation.data.queueNumber}.`,
                db: curr.db
              }
            };
          });
          if (!loginOut.ok) {
            sendJson(res, loginOut.status, { ok: false, error: loginOut.error });
            return;
          }
          const token = signAuthToken({
            role: "SMT",
            displayName: smt.smtName,
            employeeId: smt.employeeId
          });
          sendJson(res, 200, {
            ok: true,
            token,
            user: { role: "SMT", displayName: smt.smtName, employeeId: smt.employeeId },
            alreadyQueued: loginOut.alreadyQueued,
            distanceMeters: loginOut.distanceMeters,
            radiusMeters: loginOut.radiusMeters,
            checkInMessage: loginOut.checkInMessage,
            snapshot: buildPublicSnapshot(loginOut.db, false)
          });
          return;
        }
        sendJson(res, 400, { ok: false, error: "Role login tidak valid." });
        return;
      }
      if (method === "POST" && pathname === "/api/auth/google-admin") {
        const body = await readJsonBody(req);
        const tokenFromHeader = req.headers["x-google-access-token"];
        const googleAccessToken = (typeof tokenFromHeader === "string" ? tokenFromHeader : typeof body.googleAccessToken === "string" ? body.googleAccessToken : "").trim();
        if (!googleAccessToken) {
          sendJson(res, 400, { ok: false, error: "Token akses Google wajib disertakan." });
          return;
        }
        try {
          const infoRes = await fetch(
            `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(googleAccessToken)}`
          );
          const info = await infoRes.json().catch(() => ({}));
          if (!infoRes.ok || !info.email || info.email_verified !== "true") {
            sendJson(res, 401, {
              ok: false,
              error: info.error_description || "Token Google tidak valid atau email belum terverifikasi."
            });
            return;
          }
          const verifiedEmail = info.email.toLowerCase();
          const allowlistRaw = process.env.ADMIN_GOOGLE_EMAILS?.trim();
          const allowlist = allowlistRaw ? allowlistRaw.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean) : [];
          let authorized = allowlist.includes(verifiedEmail);
          if (!authorized) {
            const spreadsheetId = getConfiguredSpreadsheetId();
            const driveRes = await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=capabilities(canEdit)`,
              { headers: { Authorization: `Bearer ${googleAccessToken}` } }
            );
            if (driveRes.ok) {
              const driveMeta = await driveRes.json().catch(() => ({}));
              authorized = Boolean(driveMeta.capabilities?.canEdit);
            }
          }
          if (!authorized) {
            sendJson(res, 403, {
              ok: false,
              error: `Akun ${info.email} tidak memiliki izin editor pada Spreadsheet toko ini.`
            });
            return;
          }
          const displayName = `Admin (${info.email})`;
          const token = signAuthToken({ role: "ADMIN", displayName });
          sendJson(res, 200, {
            ok: true,
            token,
            user: { role: "ADMIN", displayName }
          });
        } catch (err) {
          sendJson(res, 502, {
            ok: false,
            error: err instanceof Error ? err.message : "Gagal memverifikasi akun Google."
          });
        }
        return;
      }
      if (method === "GET" && pathname === "/api/state") {
        const env = await readEnvelope();
        const user = extractBearerUser(req);
        const includeAudit = user?.role === "ADMIN";
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(env.db, includeAudit) });
        return;
      }
      if (method === "POST" && pathname === "/api/buddy/start") {
        const authUser = authenticateRoles(req, res, "SMT", "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === "string" ? body.employeeId.trim() : "";
        const opId = typeof body.opId === "string" ? body.opId.trim() : void 0;
        if (!employeeId) {
          sendJson(res, 400, { ok: false, error: "Employee ID wajib diisi." });
          return;
        }
        if (authUser.role === "SMT" && authUser.employeeId !== employeeId) {
          sendJson(res, 403, {
            ok: false,
            error: "SMT hanya dapat memulai sesi buddy untuk akunnya sendiri."
          });
          return;
        }
        const out = await mutateEnvelope(async (env) => {
          const mutation = startBuddySession(env.db, {
            employeeId,
            actor: authUser.employeeId ?? authUser.displayName ?? "OPERATOR",
            opId
          });
          env.db = mutation.db;
          return {
            envelope: env,
            changed: mutation.ok && !mutation.idempotentReplay,
            result: mutation
          };
        });
        if (!out.ok) {
          sendJson(res, 400, {
            ok: false,
            code: out.code,
            error: out.error,
            snapshot: buildPublicSnapshot(out.db, authUser.role === "ADMIN")
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          idempotentReplay: Boolean(out.idempotentReplay),
          session: out.data,
          snapshot: buildPublicSnapshot(out.db, authUser.role === "ADMIN")
        });
        return;
      }
      if (method === "POST" && pathname === "/api/buddy/complete") {
        const authUser = authenticateRoles(req, res, "SMT", "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
        const outcome = body.outcome;
        const transactionValue = Number(body.transactionValue ?? 0);
        const opId = typeof body.opId === "string" ? body.opId.trim() : void 0;
        if (!sessionId || outcome !== "SUCCESS" && outcome !== "NO_TRANSACTION") {
          sendJson(res, 400, { ok: false, error: "Data penyelesaian sesi tidak valid." });
          return;
        }
        const out = await mutateEnvelope(async (env) => {
          const targetSession = env.db.buddySessions.find((s) => s.sessionId === sessionId);
          if (targetSession && authUser.role === "SMT" && authUser.employeeId !== targetSession.employeeId) {
            return {
              envelope: env,
              changed: false,
              result: {
                ok: false,
                db: env.db,
                code: "FORBIDDEN",
                error: "Anda tidak berhak menyelesaikan sesi milik SMT lain."
              }
            };
          }
          const mutation = completeBuddySession(env.db, {
            sessionId,
            outcome,
            transactionValue,
            actor: authUser.employeeId ?? authUser.displayName ?? "OPERATOR",
            opId
          });
          env.db = mutation.db;
          return {
            envelope: env,
            changed: mutation.ok && !mutation.idempotentReplay,
            result: mutation
          };
        });
        if (!out.ok) {
          sendJson(res, out.code === "FORBIDDEN" ? 403 : 400, {
            ok: false,
            code: out.code,
            error: out.error,
            snapshot: buildPublicSnapshot(out.db, authUser.role === "ADMIN")
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          idempotentReplay: Boolean(out.idempotentReplay),
          data: out.data,
          snapshot: buildPublicSnapshot(out.db, authUser.role === "ADMIN")
        });
        return;
      }
      if (method === "POST" && pathname === "/api/queue/pause") {
        const authUser = authenticateRoles(req, res, "SMT", "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === "string" ? body.employeeId.trim() : "";
        const action = body.action === "RESUME" ? "RESUME" : "PAUSE";
        if (authUser.role === "SMT" && authUser.employeeId !== employeeId) {
          sendJson(res, 403, {
            ok: false,
            error: "SMT hanya dapat mengubah status pause dirinya sendiri."
          });
          return;
        }
        const out = await mutateEnvelope(async (env) => {
          const mutation = togglePauseSmt(env.db, {
            employeeId,
            action,
            actor: authUser.employeeId ?? authUser.displayName ?? "OPERATOR"
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });
        if (!out.ok) {
          sendJson(res, 400, {
            ok: false,
            error: out.error,
            snapshot: buildPublicSnapshot(out.db, authUser.role === "ADMIN")
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          snapshot: buildPublicSnapshot(out.db, authUser.role === "ADMIN")
        });
        return;
      }
      if (method === "POST" && pathname === "/api/queue/check-in") {
        const authUser = authenticateRoles(req, res, "SMT", "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const employeeId = (typeof body.employeeId === "string" && body.employeeId.trim() ? body.employeeId.trim() : authUser.employeeId ?? "").toUpperCase();
        const latitude = Number(body.latitude);
        const longitude = Number(body.longitude);
        const accuracyMeters = body.accuracyMeters !== void 0 && Number.isFinite(Number(body.accuracyMeters)) ? Math.round(Number(body.accuracyMeters)) : void 0;
        if (!employeeId) {
          sendJson(res, 400, { ok: false, error: "Employee ID wajib diisi." });
          return;
        }
        if (authUser.role === "SMT" && authUser.employeeId !== employeeId) {
          sendJson(res, 403, {
            ok: false,
            error: "SMT hanya dapat melakukan absensi GPS untuk akunnya sendiri."
          });
          return;
        }
        const currentEnv = await readEnvelope();
        const smt = currentEnv.db.smtMaster.find(
          (s) => s.employeeId === employeeId && s.activeStatus === "ACTIVE"
        );
        if (!smt) {
          sendJson(res, 404, {
            ok: false,
            error: "Akun SMT aktif tidak ditemukan di SMT_MASTER."
          });
          return;
        }
        const geo = evaluateStoreGeofence(
          latitude,
          longitude,
          currentEnv.db.settings.storeLatitude,
          currentEnv.db.settings.storeLongitude,
          currentEnv.db.settings.checkInRadiusMeters
        );
        if (!geo.validCoordinates) {
          sendJson(res, 400, {
            ok: false,
            code: "INVALID_COORDS",
            error: "Koordinat GPS tidak valid. Pastikan GPS perangkat aktif dan izinkan akses lokasi."
          });
          return;
        }
        if (!geo.withinRadius) {
          sendJson(res, 403, {
            ok: false,
            code: "OUT_OF_RANGE",
            distanceMeters: geo.distanceMeters,
            radiusMeters: geo.radiusMeters,
            error: `Absensi ditolak: jarak Anda ${geo.distanceMeters} m dari ${currentEnv.db.settings.storeName} (batas radius ${geo.radiusMeters} m).`
          });
          return;
        }
        const out = await mutateEnvelope(async (env) => {
          const wib = getWibParts(/* @__PURE__ */ new Date());
          const opDate = env.db.settings.operationalDate;
          const existing = env.db.dailyQueue.find(
            (q) => q.date === opDate && q.employeeId === employeeId && q.queueStatus !== "OFFLINE"
          );
          const accNote = accuracyMeters !== void 0 ? `\xB1${accuracyMeters}m` : "n/a";
          const coordText = `${latitude.toFixed(6)},${longitude.toFixed(6)} (${geo.distanceMeters}m/${geo.radiusMeters}m, acc=${accNote})`;
          if (existing) {
            env.db.auditLog.unshift({
              id: `AUD-${Date.now()}`,
              timestamp: wib.isoWib,
              user: authUser.employeeId ?? authUser.displayName ?? employeeId,
              action: "GPS_CHECK_IN_VERIFIED",
              previousValue: `Status=${existing.queueStatus}`,
              newValue: `${employeeId} terverifikasi di lokasi ${coordText}`
            });
            env.db.stateVersion += 1;
            return {
              envelope: env,
              changed: true,
              result: {
                ok: true,
                alreadyQueued: true,
                distanceMeters: geo.distanceMeters,
                radiusMeters: geo.radiusMeters,
                message: `Absensi GPS terverifikasi (${geo.distanceMeters} m dari toko). ${smt.smtName} sudah terdaftar di antrian (${existing.queueStatus}).`,
                db: env.db
              }
            };
          }
          const mutation = registerSmtToQueue(env.db, {
            employeeId,
            actor: `GPS_CHECK_IN:${employeeId}`
          });
          if (!mutation.ok || !mutation.data) {
            return {
              envelope: env,
              changed: false,
              result: {
                ok: false,
                alreadyQueued: false,
                distanceMeters: geo.distanceMeters,
                radiusMeters: geo.radiusMeters,
                message: mutation.error || "Gagal mendaftarkan SMT ke antrian.",
                db: env.db
              }
            };
          }
          mutation.db.auditLog.unshift({
            id: `AUD-${Date.now()}-GPS`,
            timestamp: wib.isoWib,
            user: authUser.employeeId ?? authUser.displayName ?? employeeId,
            action: "GPS_CHECK_IN_REGISTERED",
            previousValue: "UNREGISTERED",
            newValue: `${employeeId}#${mutation.data.queueNumber} @ ${coordText}`
          });
          env.db = mutation.db;
          return {
            envelope: env,
            changed: true,
            result: {
              ok: true,
              alreadyQueued: false,
              distanceMeters: geo.distanceMeters,
              radiusMeters: geo.radiusMeters,
              message: `Absensi GPS berhasil (${geo.distanceMeters} m dari toko)! ${smt.smtName} terdaftar ke ekor antrian #${mutation.data.queueNumber}.`,
              db: env.db
            }
          };
        });
        sendJson(res, out.ok ? 200 : 400, {
          ok: out.ok,
          alreadyQueued: out.alreadyQueued,
          distanceMeters: out.distanceMeters,
          radiusMeters: out.radiusMeters,
          message: out.message,
          error: out.ok ? void 0 : out.message,
          snapshot: buildPublicSnapshot(out.db, authUser.role === "ADMIN")
        });
        return;
      }
      if (method === "POST" && pathname === "/api/buddy/cancel") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
        const reason = typeof body.reason === "string" ? body.reason.trim() : "Dibatalkan oleh Admin";
        const out = await mutateEnvelope(async (env) => {
          const mutation = cancelBuddySession(env.db, {
            sessionId,
            reason,
            actor: authUser.displayName ?? "ADMIN"
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });
        if (!out.ok) {
          sendJson(res, 400, { ok: false, error: out.error });
          return;
        }
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out.db, true) });
        return;
      }
      if (method === "POST" && pathname === "/api/transactions/correct") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const transactionId = typeof body.transactionId === "string" ? body.transactionId.trim() : "";
        const newValue = Number(body.newValue ?? 0);
        const reason = typeof body.reason === "string" ? body.reason.trim() : "";
        const out = await mutateEnvelope(async (env) => {
          const mutation = correctTransactionRecord(env.db, {
            transactionId,
            newValue,
            reason,
            actor: authUser.displayName ?? "ADMIN"
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });
        if (!out.ok) {
          sendJson(res, 400, { ok: false, error: out.error });
          return;
        }
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out.db, true) });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/queue/move") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === "string" ? body.employeeId.trim() : "";
        const direction = body.direction;
        if (direction !== "UP" && direction !== "DOWN" && direction !== "TAIL") {
          sendJson(res, 400, { ok: false, error: "Arah perubahan antrian tidak valid." });
          return;
        }
        const out = await mutateEnvelope(async (env) => {
          const mutation = moveQueueEntry(env.db, {
            employeeId,
            direction,
            actor: authUser.displayName ?? "ADMIN"
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });
        if (!out.ok) {
          sendJson(res, 400, { ok: false, error: out.error });
          return;
        }
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out.db, true) });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/queue/register") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const employeeId = typeof body.employeeId === "string" ? body.employeeId.trim() : "";
        const out = await mutateEnvelope(async (env) => {
          const mutation = registerSmtToQueue(env.db, {
            employeeId,
            actor: authUser.displayName ?? "ADMIN"
          });
          env.db = mutation.db;
          return { envelope: env, changed: mutation.ok, result: mutation };
        });
        if (!out.ok) {
          sendJson(res, 400, { ok: false, error: out.error });
          return;
        }
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out.db, true) });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/smt") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const smtInput = body.smt;
        const resetPin = typeof body.resetPin === "string" ? body.resetPin.trim() : "";
        if (!smtInput?.employeeId || !smtInput?.smtName) {
          sendJson(res, 400, { ok: false, error: "Employee ID dan Nama SMT wajib diisi." });
          return;
        }
        const out = await mutateEnvelope(async (env) => {
          const wib = getWibParts(/* @__PURE__ */ new Date());
          const normalizedId = smtInput.employeeId.trim().toUpperCase();
          const existingIdx = env.db.smtMaster.findIndex((s) => s.employeeId === normalizedId);
          const record = {
            employeeId: normalizedId,
            smtName: smtInput.smtName.trim(),
            photoUrl: normalizePhotoUrl(smtInput.photoUrl),
            activeStatus: smtInput.activeStatus === "INACTIVE" ? "INACTIVE" : "ACTIVE",
            role: smtInput.role === "LEAD_SMT" || smtInput.role === "SENIOR_SMT" ? smtInput.role : "SMT",
            specialty: smtInput.specialty?.trim() || "Sales Marketing Team"
          };
          const prevText = existingIdx >= 0 ? JSON.stringify(env.db.smtMaster[existingIdx]) : "NEW";
          if (existingIdx >= 0) {
            env.db.smtMaster[existingIdx] = record;
          } else {
            env.db.smtMaster.push(record);
          }
          for (const q of env.db.dailyQueue) {
            if (q.employeeId === record.employeeId) {
              q.smtName = record.smtName;
              q.updatedAt = wib.isoWib;
            }
          }
          if (resetPin.length >= 4) {
            env.credentials.smtPinHashes[record.employeeId] = hashPasscode(resetPin);
          }
          env.db.auditLog.unshift({
            id: `AUD-${Date.now()}`,
            timestamp: wib.isoWib,
            user: authUser.displayName ?? "ADMIN",
            action: existingIdx >= 0 ? "UPDATE_SMT_MASTER" : "CREATE_SMT_MASTER",
            previousValue: prevText,
            newValue: `${record.employeeId} (${record.smtName}, ${record.activeStatus}, ${record.specialty})`
          });
          env.db.stateVersion += 1;
          return { envelope: env, changed: true, result: record };
        });
        const latest = await readEnvelope();
        sendJson(res, 200, { ok: true, smt: out, snapshot: buildPublicSnapshot(latest.db, true) });
        return;
      }
      if (method === "GET" && pathname === "/api/admin/sheets-info") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const spreadsheetId = getConfiguredSpreadsheetId();
        sendJson(res, 200, {
          ok: true,
          spreadsheetId,
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
          persistenceMode: getPersistenceMode()
        });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/sync-smt-from-sheet") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const spreadsheetUrlOrId = typeof body.spreadsheetUrl === "string" ? body.spreadsheetUrl.trim() : "";
        const googleAccessToken = typeof body.googleAccessToken === "string" ? body.googleAccessToken.trim() : void 0;
        const pulled = await pullSmtMasterFromGoogleSheet(
          spreadsheetUrlOrId || void 0,
          googleAccessToken
        );
        if (!pulled.ok) {
          sendJson(res, 502, { ok: false, error: pulled.error });
          return;
        }
        const out = await mutateEnvelope(async (env) => {
          const wib = getWibParts(/* @__PURE__ */ new Date());
          const prevCount = env.db.smtMaster.length;
          env.db.smtMaster = pulled.records;
          const nameById = new Map(pulled.records.map((r) => [r.employeeId, r.smtName]));
          const opDate = env.db.settings.operationalDate;
          for (const q of env.db.dailyQueue) {
            const updatedName = nameById.get(q.employeeId);
            if (updatedName) {
              q.smtName = updatedName;
              q.updatedAt = wib.isoWib;
            }
          }
          if (env.db.settings.systemStatus === "OPEN") {
            const alreadyInQueueOrActive = /* @__PURE__ */ new Set([
              ...env.db.dailyQueue.filter((q) => q.date === opDate && (q.queueStatus === "WAITING" || q.queueStatus === "PAUSED" || q.queueStatus === "BUDDY")).map((q) => q.employeeId),
              ...env.db.buddySessions.filter((s) => s.date === opDate && s.sessionStatus === "ACTIVE").map((s) => s.employeeId)
            ]);
            for (const rec of pulled.records) {
              if (rec.activeStatus === "ACTIVE" && !alreadyInQueueOrActive.has(rec.employeeId)) {
                env.db = registerSmtToQueue(env.db, {
                  employeeId: rec.employeeId,
                  actor: "GOOGLE_SHEETS_SYNC"
                }).db;
              }
            }
          }
          env.db.auditLog.unshift({
            id: `AUD-${Date.now()}`,
            timestamp: wib.isoWib,
            user: authUser.displayName ?? "ADMIN",
            action: "SYNC_SMT_MASTER_A_TO_F",
            previousValue: `${prevCount} SMT`,
            newValue: `${pulled.records.length} SMT via ${pulled.source} (${pulled.spreadsheetId})`
          });
          env.db.stateVersion += 1;
          return { envelope: env, changed: true, result: env.db };
        });
        sendJson(res, 200, {
          ok: true,
          source: pulled.source,
          spreadsheetId: pulled.spreadsheetId,
          count: pulled.records.length,
          snapshot: buildPublicSnapshot(out, true)
        });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/sync-all-from-sheet") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const spreadsheetUrlOrId = typeof body.spreadsheetUrl === "string" ? body.spreadsheetUrl.trim() : "";
        const tokenFromHeader = req.headers["x-google-access-token"];
        const googleAccessToken = (typeof tokenFromHeader === "string" ? tokenFromHeader : typeof body.googleAccessToken === "string" ? body.googleAccessToken : "").trim();
        const hydrated = await hydrateDatabaseFromGoogleSheet(
          spreadsheetUrlOrId || void 0,
          googleAccessToken || void 0
        );
        if (!hydrated.ok) {
          sendJson(res, 502, { ok: false, error: hydrated.error });
          return;
        }
        const out = await mutateEnvelope(async (env) => {
          env.db = hydrated.db;
          return { envelope: env, changed: true, result: env.db };
        });
        sendJson(res, 200, {
          ok: true,
          source: hydrated.source,
          spreadsheetId: hydrated.spreadsheetId,
          sessions: out.buddySessions.length,
          transactions: out.transactions.length,
          snapshot: buildPublicSnapshot(out, true)
        });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/push-snapshot-to-sheet") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const spreadsheetUrlOrId = typeof body.spreadsheetUrl === "string" ? body.spreadsheetUrl.trim() : "";
        const tokenFromHeader = req.headers["x-google-access-token"];
        const googleAccessToken = (typeof tokenFromHeader === "string" ? tokenFromHeader : typeof body.googleAccessToken === "string" ? body.googleAccessToken : "").trim();
        if (!googleAccessToken) {
          sendJson(res, 401, {
            ok: false,
            error: "Silakan Sign in with Google terlebih dahulu untuk menulis ke Google Sheets."
          });
          return;
        }
        try {
          const env = await readEnvelope();
          const result = await pushSnapshotWithOAuthToken(
            env.db,
            googleAccessToken,
            spreadsheetUrlOrId || void 0
          );
          sendJson(res, 200, {
            ok: true,
            spreadsheetId: result.spreadsheetId,
            updatedTabs: result.updatedTabs,
            syncedAt: getWibParts(/* @__PURE__ */ new Date()).isoWib
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Gagal mengirim snapshot ke Google Sheets.";
          const isAuthErr = /401|403|invalid|expired/i.test(msg);
          sendJson(res, isAuthErr ? 401 : 502, { ok: false, error: msg });
        }
        return;
      }
      if (method === "POST" && pathname === "/api/admin/settings") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const closingTimeWib = typeof body.closingTimeWib === "string" ? body.closingTimeWib.trim() : void 0;
        const slots = Array.isArray(body.slots) ? body.slots : void 0;
        const storeLatitude = body.storeLatitude !== void 0 ? Number(body.storeLatitude) : void 0;
        const storeLongitude = body.storeLongitude !== void 0 ? Number(body.storeLongitude) : void 0;
        const checkInRadiusMeters = body.checkInRadiusMeters !== void 0 ? Number(body.checkInRadiusMeters) : void 0;
        const out = await mutateEnvelope(async (env) => {
          const wib = getWibParts(/* @__PURE__ */ new Date());
          const prev = `${env.db.settings.closingTimeWib} | slots=${env.db.settings.slots.filter((s) => s.active).length} | geo=${env.db.settings.storeLatitude},${env.db.settings.storeLongitude} r=${env.db.settings.checkInRadiusMeters}m`;
          if (closingTimeWib && /^\d{2}:\d{2}$/.test(closingTimeWib)) {
            env.db.settings.closingTimeWib = closingTimeWib;
          }
          if (storeLatitude !== void 0 && storeLongitude !== void 0 && isValidCoordinatePair(storeLatitude, storeLongitude)) {
            env.db.settings.storeLatitude = Number(storeLatitude.toFixed(6));
            env.db.settings.storeLongitude = Number(storeLongitude.toFixed(6));
          }
          if (checkInRadiusMeters !== void 0 && Number.isFinite(checkInRadiusMeters)) {
            env.db.settings.checkInRadiusMeters = sanitizeRadiusMeters(checkInRadiusMeters);
          }
          if (slots && slots.length === 3) {
            env.db.settings.slots = slots.map((s) => ({
              slotCode: s.slotCode,
              floor: s.floor === 2 ? 2 : 1,
              entranceName: s.floor === 2 ? "Gate Entrance 2, Floor 2" : "Gate Entrance 1, Floor 1",
              shortLabel: s.shortLabel,
              active: Boolean(s.active)
            }));
          }
          env.db.auditLog.unshift({
            id: `AUD-${Date.now()}`,
            timestamp: wib.isoWib,
            user: authUser.displayName ?? "ADMIN",
            action: "UPDATE_SYSTEM_SETTINGS",
            previousValue: prev,
            newValue: `${env.db.settings.closingTimeWib} | slots=${env.db.settings.slots.filter((s) => s.active).length} | geo=${env.db.settings.storeLatitude},${env.db.settings.storeLongitude} r=${env.db.settings.checkInRadiusMeters}m`
          });
          const evaluated = evaluateClosingAndRollover(
            env.db,
            /* @__PURE__ */ new Date(),
            authUser.displayName ?? "ADMIN"
          );
          env.db = evaluated.db;
          env.db.stateVersion += 1;
          return { envelope: env, changed: true, result: env.db.settings };
        });
        const latest = await readEnvelope();
        sendJson(res, 200, { ok: true, settings: out, snapshot: buildPublicSnapshot(latest.db, true) });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/close-daily") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const out = await mutateEnvelope(async (env) => {
          const now = /* @__PURE__ */ new Date();
          const wib = getWibParts(now);
          const simulatedClosingDate = /* @__PURE__ */ new Date(
            `${wib.date}T${env.db.settings.closingTimeWib}:05+07:00`
          );
          const effectiveNow = now.getTime() >= simulatedClosingDate.getTime() ? now : simulatedClosingDate;
          const evaluated = evaluateClosingAndRollover(
            env.db,
            effectiveNow,
            authUser.displayName ?? "ADMIN"
          );
          env.db = evaluated.db;
          return { envelope: env, changed: evaluated.changed, result: env.db };
        });
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out, true) });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/new-day") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const out = await mutateEnvelope(async (env) => {
          const currentOp = env.db.settings.operationalDate;
          const nextDateObj = /* @__PURE__ */ new Date(`${currentOp}T09:00:00+07:00`);
          nextDateObj.setUTCDate(nextDateObj.getUTCDate() + 1);
          const evaluated = evaluateClosingAndRollover(
            env.db,
            nextDateObj,
            authUser.displayName ?? "ADMIN"
          );
          env.db = evaluated.db;
          return { envelope: env, changed: evaluated.changed, result: env.db };
        });
        sendJson(res, 200, { ok: true, snapshot: buildPublicSnapshot(out, true) });
        return;
      }
      if (method === "GET" && pathname === "/api/admin/download-xlsx") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const env = await readEnvelope();
        const xlsxBuffer = generateBuddyQueueXlsx(env.db);
        res.statusCode = 200;
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="BUDDY_QUEUE_Informa_Cilegon.xlsx"'
        );
        res.end(xlsxBuffer);
        return;
      }
      if (method === "GET" && pathname === "/api/admin/download-gas-code") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const code = await resolveGasCodeText();
        if (!code) {
          sendJson(res, 404, { ok: false, error: "File gas/Code.gs tidak ditemukan." });
          return;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="Code.gs"');
        res.end(code);
        return;
      }
      if (method === "POST" && pathname === "/api/admin/test-gas") {
        const authUser = authenticateRoles(req, res, "ADMIN");
        if (!authUser) return;
        const body = await readJsonBody(req);
        const rawUrl2 = typeof body.gasUrl === "string" ? body.gasUrl.trim() : "";
        const secret = typeof body.secret === "string" ? body.secret.trim() : process.env.GAS_SHARED_SECRET ?? "";
        let parsed;
        try {
          parsed = new URL(rawUrl2);
        } catch {
          sendJson(res, 400, { ok: false, error: "URL Web App GAS tidak valid." });
          return;
        }
        if (parsed.protocol !== "https:" || parsed.hostname !== "script.google.com") {
          sendJson(res, 400, {
            ok: false,
            error: "URL harus menggunakan https://script.google.com/macros/s/.../exec"
          });
          return;
        }
        try {
          const env = await readEnvelope();
          const resp = await fetch(parsed.toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "SYNC_SNAPSHOT",
              secret,
              db: env.db
            })
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.ok) {
            sendJson(res, 502, {
              ok: false,
              error: data.error || `GAS mengembalikan status HTTP ${resp.status}`
            });
            return;
          }
          sendJson(res, 200, { ok: true, syncedAt: data.syncedAt });
          return;
        } catch (err) {
          sendJson(res, 502, {
            ok: false,
            error: err instanceof Error ? err.message : "Gagal menghubungi URL GAS."
          });
          return;
        }
      }
      if (pathname === "/api/cron/daily-closing") {
        const cronSecret = process.env.CRON_SECRET?.trim();
        if (cronSecret) {
          const authHeader = req.headers.authorization;
          const auth = Array.isArray(authHeader) ? authHeader[0] : authHeader;
          if (auth !== `Bearer ${cronSecret}`) {
            sendJson(res, 401, { ok: false, error: "Unauthorized cron call" });
            return;
          }
        }
        const env = await readEnvelope();
        sendJson(res, 200, {
          ok: true,
          systemStatus: env.db.settings.systemStatus,
          reportStatus: env.db.settings.reportStatus,
          operationalDate: env.db.settings.operationalDate,
          serverTimeWib: getWibParts(/* @__PURE__ */ new Date()).isoWib
        });
        return;
      }
      sendJson(res, 404, { ok: false, error: `Endpoint tidak ditemukan: ${pathname}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Terjadi kesalahan internal server.";
      console.error("[BUDDY QUEUE API Error]", err);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: message });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };
}

// src/server/apiEntry.ts
var handler = createApiHandler();
async function vercelApiHandler(req, res) {
  try {
    await handler(req, res);
  } catch (err) {
    console.error("[BUDDY QUEUE Vercel Handler Error]", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : "Internal server error"
        })
      );
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
export {
  vercelApiHandler as default
};
