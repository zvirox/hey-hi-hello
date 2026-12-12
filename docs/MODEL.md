# Optional MiniLM inventory

The installer stores seven files under `~/.hey-hi-hello/models/all-MiniLM-L6-v2`. The total payload is **102,250,131 bytes** before filesystem overhead and the separate vector cache. Linux, macOS and Windows use the same JavaScript and WebAssembly files, with zero platform-specific native add-ons. Only Linux x64 was smoke-tested.

| Component | Pin | License | Bytes |
| --- | --- | --- | ---: |
| [MiniLM weights](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/blob/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/onnx/model.onnx) | FP32 ONNX | Apache-2.0 | 90,405,214 |
| [Tokenizer JSON and configuration](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/1110a243fdf4706b3f48f1d95db1a4f5529b4d41) | Same revision | Apache-2.0 | 466,597 |
| [Hugging Face Tokenizers](https://www.npmjs.com/package/@huggingface/tokenizers/v/0.2.0) | 0.2.0 | Apache-2.0 | 98,937 |
| [ONNX Runtime Web](https://www.npmjs.com/package/onnxruntime-web/v/1.22.0) | 1.22.0 | MIT | 11,279,383 |

The [model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) identifies the license and intended English-language use. The pinned revision is `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`. The downloaded weights matched the Hub's published SHA-256 of `6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452`.

The [installer](../src/model-installer.ts) pins each file's length and SHA-256. Model assets come from Hugging Face and its download hosts. The four runtime files come from jsDelivr's npm mirror and were checked against the corresponding npm tarballs after verifying their registry SHA-512 integrity values. Loading rechecks all seven local files before importing the runtime.

The provider uses single-threaded WebAssembly SIMD, batches of up to eight, at most 16,384 UTF-16 code units per input and 256 WordPiece tokens including special tokens. It excludes padding from mean pooling and L2-normalizes each 384-dimensional vector. Long inputs lose trailing context.

A Linux x64 smoke run on Node 26.15.0 with the bundled modules took 884 ms to verify and load, then 72 ms to encode a short query. Peak process RSS was about 523 MiB including the temporary installation step. This single observation does not establish a latency or memory bound for indexing or ranking.
