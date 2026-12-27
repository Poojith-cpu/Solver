# Brand asset pass

Stage each completed asset under `/workspace/.grok/`, then hand it over atomically. Do not stage inside `public/`.

```sh
node scripts/write-atomic.mjs /workspace/.grok/og.jpg.tmp public/og.jpg
```

For game banners, use a separate staged file and target:

```sh
node scripts/write-atomic.mjs /workspace/.grok/x-banner.jpg.tmp public/x-banner.jpg
```
