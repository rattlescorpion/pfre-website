# PFRE Laravel backend

This folder is reserved for the Laravel application imported from `rattlescorpion/pfre-omni`.

The source repository has not been copied into this folder yet. This marker intentionally avoids presenting an incomplete import as a working backend.

Source: https://github.com/rattlescorpion/pfre-omni/tree/main

Before importing, exclude local Mailpit database files, runtime data, credentials, private keys, real environment files and generated dependencies. Keep the Laravel project isolated from the Vercel website root so its Composer/Vite configuration cannot replace the existing website build.

See [the consolidation plan](../../docs/REPOSITORY_CONSOLIDATION.md) for the target layout, runtime boundaries and validation gates.
