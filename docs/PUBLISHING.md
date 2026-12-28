# Publishing checklist

[Install from source](../README.md#run-the-demo) for development. This checklist is for maintainers preparing a release.

## 1. Check the repository and package identity

- Confirm that `package.json`, `server.json` and `mcpb/manifest.json` point to [seanjethro/haiwell-cloud-scada-develop-mcp](https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp).
- Match `package.json` → `mcpName` to `server.json` → `name`. The current identifier is `io.github.seanjethro/haiwell-cloud-scada-mcp`.
- Verify package ownership and the version in all manifests, both READMEs and both skills. Fork maintainers must use their own namespace.

## 2. Check a clean build

```sh
npm install
npm run lint
npm run verify:guards
npm run demo
npm run build:mcpb
npm test
npm pack --dry-run
```

Inspect the SVG, XML and PDF in `demo-output/`. Check the tarball against the `files` allowlist in `package.json`. Exclude local settings, demo outputs, project files, credentials and dependencies.

## 3. Publish to npm

Only run the release steps from the intended account and reviewed commit.

```sh
npm login
npm publish --access public
```

After publishing, check the package version and repository on npm, then verify the installed command in an empty directory before advertising it.

```sh
npm view haiwell-cloud-scada-mcp version repository
npx -y haiwell-cloud-scada-mcp --version
```

## 4. Publish to the MCP Registry

Follow the [MCP Registry publisher instructions](https://github.com/modelcontextprotocol/registry) for the current CLI and schema. Authenticate with the GitHub account that owns the namespace and submit `server.json`.

```sh
mcp-publisher login github
mcp-publisher publish
```

## 5. Check the public listing

Verify both README languages, repository topics, CI status, package links and client setup. For directory submissions, link to the [HMI gallery](../README.md#hmi-gallery) and the [offline example](../examples/chiller.mjs). Include the exact measurement scope when citing the [tool list benchmark](./TOOLS.md#tool-profiles-and-context-size).
