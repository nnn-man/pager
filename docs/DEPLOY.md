# GitHub Pages deployment notes

## Recommended route

Use GitHub Actions and Pages artifacts:

```yaml
- uses: actions/upload-pages-artifact@v3
  with:
    path: dist

- uses: actions/deploy-pages@v4
```

The full workflow is in `.github/workflows/deploy-pages.yml`.

## Repository settings

Open `Settings` -> `Pages` and set `Source` to `GitHub Actions`.

## Custom domain / HTTPS

Device orientation permission is most reliable on a secure HTTPS origin. GitHub Pages provides HTTPS for `github.io` Pages sites automatically, and custom domains can enforce HTTPS after DNS/TLS provisioning completes.
