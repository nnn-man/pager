# MMD Figure Viewer for GitHub Pages

Webブラウザだけで動くMMDビューアーです。

- PMX / PMD モデルをZIPまたは展開済みフォルダから読み込み
- VMD、またはVMD入りZIPを読み込み、再生 / 一時停止
- スマホの姿勢センサーでカメラ位置を変更
- GitHub Pagesに自動デプロイするGitHub Actions付き
- モデルやモーションのデータはリポジトリに含めない設計

## 重要: モデルは公開サイトに置かない

このテンプレートは、モデルファイルをGitHub Pagesへアップロードしない方式です。

MMDモデルやモーションには「転載・再配布禁止」の利用規約が付いていることが多く、公開GitHub PagesにPMX/PMD、テクスチャ、VMD、配布ZIPを置くと、モデルデータを公開配布している状態になり得ます。

そのため、このビューアーでは閲覧者が自分の端末に持っているZIP/フォルダを、ブラウザ内で直接読み込みます。ファイルはサーバーへ送信されません。

## ローカル起動

```bash
npm install
npm run dev
```

表示されたURLをPCブラウザで開きます。
スマホ姿勢カメラを実機で試す場合、センサーAPIはHTTPSが必要になるブラウザがあります。最終確認はGitHub Pages上で行うのが簡単です。

## GitHub Pagesへデプロイ

1. GitHubで新しいリポジトリを作成します。
2. このテンプレート一式をリポジトリへ入れます。
3. `main` ブランチへpushします。
4. GitHubの `Settings` → `Pages` を開きます。
5. `Build and deployment` の `Source` を `GitHub Actions` にします。
6. `Actions` タブで `Deploy to GitHub Pages` が成功すると、PagesのURLが発行されます。

このリポジトリには `.github/workflows/deploy-pages.yml` が入っているため、push後に自動で `npm run build` して `dist` をPagesへ公開します。

## 使い方

1. 公開されたPages URLを開きます。
2. `MMDモデルZIPを選択` から、手元のMMD配布ZIPを選びます。
   - 日本語ファイル名のZIPにも対応するため、Shift_JISファイル名の復号を試します。
   - ZIP内に `.pmx` または `.pmd` が必要です。
3. 必要に応じて `VMD / VMD入りZIPを選択` からモーションを選びます。
4. スマホで見る場合は `姿勢カメラ ON` を押し、許可ダイアログが出たら許可します。
5. 視点がずれてきたら `正面リセット` を押します。

PCではマウスドラッグ、スマホではタッチでもカメラ操作できます。

## 既存のClaude/Codex製ビューアーに混ぜる場合

最低限コピーするものは次の2つです。

- `.github/workflows/deploy-pages.yml`
- `vite.config.js` の `base: './'` 設定

既存アプリがViteでない場合でも、GitHub Actions側の `Build static site` と `Upload Pages artifact` の `path` を、既存のビルド出力ディレクトリに合わせれば使えます。

例:

```yaml
- name: Build static site
  run: npm run build

- name: Upload Pages artifact
  uses: actions/upload-pages-artifact@v3
  with:
    path: dist
```

## ディレクトリ構成

```text
.
├── .github/workflows/deploy-pages.yml
├── public/.nojekyll
├── src/main.js
├── src/style.css
├── index.html
├── package.json
├── vite.config.js
└── docs/
```

## 注意点

- 物理演算はデプロイ簡略化のため初期状態ではOFFです。VMDのボーンアニメーション、IK、表情はMMDAnimationHelperで再生します。
- カメラVMDの再生は未実装です。スマホ姿勢カメラと競合しやすいため、このテンプレートではモデルモーション再生に絞っています。
- 大きなモデルZIPはスマホのメモリを消費します。読み込みが止まる場合はPCで展開済みフォルダ読み込みを試してください。
- `.gitignore` でPMX/PMD/VMDや `public/models/` を除外しています。再配布可能な自作モデルをあえて公開したい場合だけ、規約確認後に変更してください。
