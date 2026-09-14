
# How to install fla--

## Installation Requirements
This project runs on node versions >= 24.

## Cloning the repo

```bash
git clone https://sdp.ms.wits.ac.za/sudoers-2/fla-docs--.git
cd fla-docs--
```

## Installing dependencies
The project uses better-auth, pg(postgres pooling) and other modules.
run
```bash
npm i
```
to install all modules needed.

## Running locally
In order to run the site on localhost:
```bash
npm run dev
```
The site will now be hosted on localhost:3000.

## Environment Variables
The site will not run correctly without the correct credentials being present in a .env.local file. This will be provided elsewhere.



