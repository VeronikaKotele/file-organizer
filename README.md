# file-organizer

A Node.js CLI for scanning a directory, finding duplicate files, copying files
into type-based folders, and previewing or deleting old files.

```text
node file-organizer.js scan <directory>
node file-organizer.js duplicates <directory>
node file-organizer.js organize <source> --output <directory>
node file-organizer.js cleanup <directory> --older-than <days> [--confirm]
```

Cleanup is a dry run unless `--confirm` is provided. Organization copies the
source files and never overwrites existing files in the destination. Files at
least 10 MB are copied and hashed using streams.

The same commands are available as npm scripts, for example:

```text
npm run scan -- <directory>
npm run cleanup -- <directory> --older-than 90
```
