# Babylon.js 移植ウォークスルー

このフォークでは Three.js から Babylon.js への移行を進めている。方針は、既存の `three-vrm-*` パッケージと並べる形で `babylon-vrm-*` パッケージを新たに作り、各 Babylon パッケージが機能パリティに達した時点で対応する Three 側を退役させていくこと。エンジン非依存な 8 つの `@pixiv/types-*` スキーマパッケージは共有のまま残す。

ターゲットスコープ: `@h-yanagawa/`（仮）。ライセンス: MIT（継承）。

## マイルストーンマップ

| ID | スコープ | ステータス |
|----|------|--------|
| M0 | スキャフォールド + 抽象化 + 基本テスト | ✅ 完了 |
| M1 | `babylon-vrm-core` — loader plugin、humanoid、meta | ✅ 完了 |
| M2 | Expressions / LookAt / FirstPerson | ✅ 完了 |
| M3 | `babylon-vrm-animation` | ✅ 完了 |
| M4 | `babylon-vrm-node-constraint` | ✅ 完了 |
| M5 | `babylon-vrm-springbone` | ⚠️ 部分完了（ロード+マネージャ完成、Verlet 数値は WIP） |
| M6 | `babylon-vrm-materials-mtoon` Phase A (ShaderMaterial) | ⚠️ 部分完了（PBR フォールバック、トゥーンシェーダ WIP） |
| M7 | `babylon-vrm-materials-v0compat` + hdr-emissive | ✅ 完了 |
| M8 | `babylon-vrm` umbrella + 統合 | ✅ 完了 |
| M9 | `three-vrm-*` パッケージ削除 | 保留 |
| M10 | MToon Phase B (NodeMaterial / WebGPU) | 保留 |

## M0 — 完了内容

### `packages/babylon-vrm-core/`

新たなワークスペースパッケージ。`packages/three-vrm-core/` の構造を踏襲し、以降の移植を機械的に進められる形にしてある:

- **`package.json`** — `@h-yanagawa/babylon-vrm-core@0.0.0`。既存の `@pixiv/types-vrm-*` スキーマパッケージに依存。`@babylonjs/core` と `@babylonjs/loaders` は peerDependency (`^8 || ^9`)。
- **`src/types/IVrmNode.ts`** — エンジン依存を薄めたノード抽象。純数学レイヤ（spring bone、constraint、lookAt）は `BABYLON.TransformNode` を直接扱わずこのインタフェースを使うので、フェイクに対するユニットテストが可能で、Babylon 固有事情を知らずに済む。
- **`src/types/BabylonNodeAdapter.ts`** — Babylon `TransformNode` を `IVrmNode` としてラップ。glTF loader からシーングラフノードを受け取る境界で使う。
- **`src/utils/setFromUnitVectorsToRef.ts`** — `THREE.Quaternion.setFromUnitVectors` を再実装（Babylon にはない）。spring bone、aim constraint、roll constraint がこれに依存するため core に置く。
- **`src/tests/createTestScene.ts`** — `NullEngine + Scene` のハーネス。ダミーの `FreeCamera` も入れている（Babylon の描画パスは headless でもアクティブカメラが必要）。
- **`src/tests/matchers/`** — `toBeCloseToVector3` / `toBeCloseToQuaternion` の Vitest マッチャを Babylon 型用に作り直したもの。

### リポジトリ全体の変更

- **ルートの `package.json`** — `@babylonjs/core` と `@babylonjs/loaders` を `devDependencies` に追加。Vitest がワークスペース全体で 1 度だけ解決するよう、パッケージごとではなくルートに置く。
- **`bin/build.mjs`** — esbuild の `external` リストに `@babylonjs/core` と `@babylonjs/loaders` を追加。これがないと Babylon がバンドルにインライン化されてしまう（≈5.9 MB ⇄ ≈1 KB）。

### 検証済みの計画前提

- **Babylon `Bone` ↔ `TransformNode` の同期方向**。計画は humanoid bone をリンクされた TransformNode を介して動かすことを前提としており、同期が `Bone ← TransformNode` 方向であることが必要。`@babylonjs/core/Bones/skeleton.ts` を読み（`prepare()` が `node.position/rotationQuaternion/scaling` を bone にコピーしている）、さらに `src/tests/boneTransformSync.test.ts` でライブテストして確認済み。headless テストでのトリガは `Skeleton.prepare(true)`、通常レンダリングでは毎フレームのメッシュ描画。

### テスト・ビルドの状態

```
pnpm test       # 14 ファイル、102 テスト合格（リグレッションなし）
pnpm build      # babylon-vrm-core ESM 1.1 KB / CJS 1.5 KB
```

## M1 — 完了内容

VRM コアロード経路。`.vrm` ファイルを Babylon シーンにロードし、humanoid bone とメタデータを公開する型付きハンドルでラップできるようになった。

### 型のみのモジュール（ランタイム影響なし）

- `src/humanoid/VRMHumanBoneName.ts` / `VRMRequiredHumanBoneName.ts` / `VRMHumanBoneList.ts` / `VRMHumanBoneParentMap.ts` — bone 名の列挙体。three-vrm と同一。
- `src/humanoid/VRMHumanBone.ts` — bone を `{ node: TransformNode }` として定義。
- `src/humanoid/VRMHumanBones.ts`、`VRMPose.ts`、`VRMPoseTransform.ts`
- `src/meta/VRM0Meta.ts` / `VRM1Meta.ts` / `VRMMeta.ts` — メタデータ形状。`VRM0Meta.texture` は `BaseTexture`（`THREE.Texture` の Babylon 等価）として型付け。

### Humanoid ランタイム

- `src/humanoid/VRMRig.ts` — bone 状態コンテナ。コンストラクト時に rest pose を取得し、`getPose` / `setPose` / `resetPose` をサポート。
- `src/humanoid/VRMHumanoidRig.ts` — 並行する正規化 TransformNode ツリーを構築。各正規化ボーンのローカル位置は raw rig 内で最も近い humanoid 祖先からのワールド空間オフセットに設定され、正規化回転が親の回転と切り離される。`update()` メソッドが `raw.q = invParentWorld * rig.q * parentWorld * boneRest` の式で正規化回転を raw rig に伝播する。
- `src/humanoid/VRMHumanoid.ts` — 両 rig を `getRawBoneNode` / `getNormalizedBoneNode` / `setRawPose` 等で公開するファサード。

### glTF loader 拡張

- `src/loader/VRMCoreLoaderExtension.ts` — Babylon の `IGLTFLoaderExtension`（`VRMC_vrm` と旧 `VRM` (0.x) 拡張キー対応）。`onLoading()` で拡張 JSON をパースし、`onReady()` で humanoid bone のインデックスを `_babylonTransformNode` リンクに解決し、結果を自身の `runtime: VRMRuntime` フィールドに格納する。
- `src/loader/registerVRMCoreLoaderExtension.ts` — `registerGLTFExtension` を介した冪等なグローバル登録。Babylon の loader registry はプロセスグローバルなのでアプリで 1 回呼ぶ。

### トップレベル API

- `src/loadVrmAsync.ts` — `loadVrmAsync(scene, source, options)`。仕組み:
  1. VRM 拡張を遅延登録。
  2. `SceneLoader.OnPluginActivatedObservable` を 1 度だけ購読し、有効化された `GLTFFileLoader` をキャプチャ。続いて `onExtensionLoadedObservable` でこのロード用の `VRMCoreLoaderExtension` インスタンスをキャプチャ。
  3. `LoadAssetContainerAsync` を呼んで完了を待つ。
  4. キャプチャした拡張から `runtime` を読み取り、すべてを `BabylonVRM` でラップ。
- `src/BabylonVRM.ts` — ユーザ向けハンドル。`scene`、`container`、`rootNode`、`meta`、`humanoid` を保持し、`update(delta)` と `dispose()` を公開。後続マイルストーンで `expressionManager`、`lookAt`、`firstPerson` 等を追加する。

### テスト・デモ

- `src/tests/loadVrmAsync.integration.test.ts` — `packages/three-vrm-animation/examples/models/VRM1_Constraint_Twist_Sample.vrm` を `NullEngine` でロードし、`meta.metaVersion === '1'` と humanoid が raw・normalized 両方の bone ノードを解決することをアサート。
- `examples/basic.html` — 最小ブラウザデモ。デフォルト PBR マテリアルでインタラクティブカメラ付きで VRM をロード。
- `examples/babylon-side.html` および `examples/three-side.html` — 同じ VRM を、それぞれのエンジンで同じ humanoid sin 駆動モーションを使って描画する対デモ。
- `examples/compare.html` — 上記 2 デモを iframe で並べる比較ラッパ。両スタックが同じ humanoid pose に到達することを目視で確認できる。
- `examples/babylon-shim.js` および `examples/babylon-loaders-shim.js` — Babylon の UMD グローバルを再エクスポートする小さな ESM モジュール。HTML デモは `<script src=…cdn.babylonjs.com…>` で Babylon をロードし、import map で `@babylonjs/core` 等の deep path をこれらのシムにマップする。esm.sh 経由 ESM だと glTF loader 拡張の登録がランタイムと別モジュールアイデンティティで動き、`.glb` シーンロードが壊れたため。

ローカルでデモをブラウズするにはリポジトリルートをサーブして（例: `python3 -m http.server 8765`）、`http://localhost:8765/packages/babylon-vrm-core/examples/compare.html` を開く。

### ステータス

```
pnpm test          # 15 ファイル、103 テスト（102 + 統合 1）合格
pnpm build         # babylon-vrm-core ESM 16.2 KB / CJS 16.9 KB
```

### 視覚確認

`examples/compare.html` をブラウザで開いて確認済み。同じ VRM (`VRM1_Constraint_Twist_Sample.vrm`) が両エンジンでロードされ、同じカメラフレーミングで描画される。フレームごとの humanoid pose 更新（正規化リグ経由で `head.y = lua.z = rua.x = ¼π·sin(πt)`）が両側で同等のポーズに到達する。Babylon は今のところデフォルト PBR マテリアル、three-vrm 側は MToon を使うため品質差はある。これは M6 で埋まる。

デモ作業中の学び:

- esm.sh 配信の Babylon ESM は不安定。glTF loader plugin の登録がランタイムと別モジュールアイデンティティで動き、`.glb` シーンが「Unsupported version: 2.0」や JSON パースエラーで落ちる。`cdn.babylonjs.com` 経由で UMD ロードし、ESM import を `window.BABYLON` を再エクスポートするシムモジュールにルーティングするのが正解。
- Babylon `ArcRotateCamera` のデフォルト（`fov ≈ 0.8 rad`、`beta = π/2.4`）は three.js `PerspectiveCamera` のデフォルトと一致しない。視覚パリティを取るには `fov = 30° vertical`、`fovMode = 0`、`alpha = π/2`、`beta = π/2`、`radius = 3` に設定。

## M2 — 完了内容

3 つの機能を Explore エージェント仕様 3 つ分（M2-A/C/E のマルチエージェント計画 Phase 1 参照）に基づいて並列移植:

### Expressions (`src/expressions/`)

- `VRMExpression`、`VRMExpressionManager` — three-vrm のオーバーライド乗数アルゴリズム（blink/lookAt/mouth）を引き継いだエンジン非依存レジストリ。
- `VRMExpressionMorphTargetBind` — `INode._primitiveBabylonMeshes` が返すすべての `AbstractMesh` に対して 1 つの glTF morph index をファンアウトするので、複数プリミティブの mesh も正しくブレンドされる（計画リスク #2）。
- `VRMExpressionMaterialColorBind` — PBRMaterial の `albedoColor`/`emissiveColor`/`alpha`、StandardMaterial の `diffuseColor`/`emissiveColor`/`alpha` をカバー。MToon 専用カラースロット（`shadeColor`、`outlineColor` 等）は当面サイレント no-op、M6 で Babylon MToonMaterial が完成したら書き始める。
- `VRMExpressionTextureTransformBind` — アニメーション対象テクスチャを変更前にクローンし、`uOffset/vOffset/uScale/vScale` を弄っても他のマテリアルがテクスチャを共有していても影響を受けないようにする。

### FirstPerson (`src/firstPerson/`)

- `VRMFirstPerson` が `'firstPersonOnly' | 'thirdPersonOnly' | 'auto' | 'both'` アノテーションを公開。カメラ可視性は `AbstractMesh.layerMask`（three.js の Object3D.layers ビットマスクの等価）で実装。
- `auto` モードは候補 mesh の頂点 skin index/weight を歩いて head bone またはその子孫の影響があるかどうかを判定する。あれば mesh 全体が third-person-only になる。注: これは安全側の近似で、three-vrm の三角形単位 headless 再構築はユースケース要請が出るまで保留。
- Babylon の `VertexBuffer.MatricesIndicesKind` 等は UMD バンドルに公開されていないため、実装は文字列リテラル（`"matricesIndices"`、`"matricesWeights"`）を直接使う。

### LookAt (`src/lookAt/`)

- `VRMLookAtRangeMap`、`VRMLookAtBoneApplier`、`VRMLookAtExpressionApplier`、`VRMLookAt` は three-vrm を 1:1 でミラー。純粋なクォータニオン演算で、Babylon 固有部分は YXZ Euler 順序のみ（`Quaternion.RotationYawPitchRoll` で対応）。
- bone applier は **正規化** リグに書き込むので、`VRMHumanoidRig.update()` が目の回転を raw bone へ伝播する。M1 の humanoid update と同じトリック。
- `BABYLON.TmpVectors`（UMD シムにもない）を避け、モジュールローカルなスクラッチ `Vector3` を保持。

### Loader まわり

`VRMCoreLoaderExtension` の `onReady()` で `expressionManager`、`firstPerson`、`lookAt` も構築。`VRMRuntime` と `BabylonVRM` を拡張してそれらを公開。`BabylonVRM.update(delta)` は humanoid → lookAt → expression の順で tick する。

### テスト・デモ

- `src/tests/loadVrmAsync.integration.test.ts` に 3 つの統合テストを追加。フィクスチャ VRM をロードすると `happy` プリセットを持つ expression manager が populated され、firstPerson アノテーション集合が空でなく、lookAt が例外を投げずに動くことを確認。
- `examples/babylon-side.html` と `examples/three-side.html` を拡張して周回 lookAt ターゲットと slow-sin の "happy" expression スイープを追加。`compare.html` で両エンジンが同じ閉眼スマイルに到達するのが見える。

### ステータス

```
pnpm test          # 15 ファイル、106 テスト（新規 3）合格
pnpm build         # babylon-vrm-core ESM ~26 KB / CJS ~27 KB
```

### 学び

- Babylon の `TmpVectors` と `VertexBuffer` は `cdn.babylonjs.com` の UMD バンドルにエクスポートされない。`babylon-vrm-core` がそれらを import すると、ブラウザデモがそのまま壊れる。原則: Babylon クラスの static や内部スクラッチヘルパに依存せず、自前で書く。
- M1 で導入した Babylon UMD シムは引き続きデモで機能しているが、`babylon-vrm-core` で新しく使う Babylon シンボルは毎回 `examples/babylon-shim.js` にも追加が必要。これを避けるため可能な限りポータブルなコードを書くようにしている。

## M3 — 完了内容

新パッケージ `packages/babylon-vrm-animation/`（スコープ `@h-yanagawa/`）。`.vrma`（VRMC_vrm_animation）のロードと、Babylon の `AnimationGroup` を介した再生を追加。

### エンジン非依存コア

- `VRMAnimation` (`src/VRMAnimation.ts`) — パース済みの humanoid 回転/平行移動トラック、表情ウェイトトラック、オプションの lookAt クォータニオントラックを保持する純データクラス。トラックはフラットな `Float32Array`。
- `parseVrmAnimation(loader)` (`src/parseVrmAnimation.ts`) — `loader.gltf` から直接パース済み glTF JSON を読み、各チャンネル/サンプラを歩いて Babylon 内部の `_loadFloatAccessorAsync` でアクセサデータをデコードし、three-vrm が使うワールド→ローカル回転変換 (`a_local = parentWorld * a_world * boneWorldInverse`) を適用する。Babylon 固有のランタイム型は結果に埋め込まないので、出力は将来別エンジンでも再利用できる。

### Babylon グルー

- `createVRMAnimationGroup(vrmAnim, vrm, scene)` (`src/createVRMAnimationGroup.ts`) — `VRMAnimation` とターゲット `BabylonVRM` から `BABYLON.AnimationGroup` を作る:
  - Humanoid 回転トラック → `ANIMATIONTYPE_QUATERNION` の `Animation` で `normalizedBone.rotationQuaternion` をターゲット。
  - Hips 平行移動トラック → `ANIMATIONTYPE_VECTOR3` で `normalizedBone.position`。
  - 表情トラック → 名前ごとに `{ value: 0 }` ホルダ。`scene.onBeforeRenderObservable` のコールバックで毎フレーム `vrm.expressionManager.setValue(name, holder.value)` に流す。AnimationGroup が dispose されたらコールバックも外す（Babylon の AnimationGroup には `onDisposeObservable` がないので `group.dispose` をラップする）。
  - LookAt トラック → `VrmLookAtQuaternionProxy` インスタンスにバインド（下記参照）。`vrm.lookAt.autoUpdate` を `false` に切り替えてトラックが権威的ドライバになるようにする。
- `VrmLookAtQuaternionProxy` (`src/VrmLookAtQuaternionProxy.ts`) — `rotationQuaternion` アクセサを持つ素の JS クラス。setter で受け取った Quaternion を YXZ Euler に分解し、結果を `vrmLookAt.yaw`/`.pitch` に書き込む。Babylon のアニメーションランタイムは setter ベースのプロパティを尊重する（`runtimeAnimation.js:289-358` で確認済み）ので、three-vrm の `_onChangeCallback` ハックよりクリーン。

### Loader 拡張 + トップレベル API

- `VRMAnimationLoaderExtension` は `VRMC_vrm_animation` をキーとする Babylon `IGLTFLoaderExtension`。`onReady` が `parseVrmAnimation` をトリガし、トップレベルヘルパが `await` できるよう `runtimePromise` を解決する。
- `loadVrmAnimationAsync(scene, source)` は拡張を登録し、`loadVrmAsync` と同じ `SceneLoader.OnPluginActivatedObservable` キャプチャパターンで拡張インスタンスを取り、AssetContainer を dispose する（`.vrma` ファイルは mesh を生まない）。

### テスト・デモ

- `src/tests/loadVrmAnimationAsync.integration.test.ts` がフィクスチャの `packages/three-vrm-animation/examples/models/test.vrma` を `NullEngine` でロードし、最低 1 つの humanoid 回転トラックが妥当な形で存在することをアサート。
- `examples/babylon-side.html` と `examples/three-side.html` がそれぞれ `test.vrma` をロードし、`createVRMAnimationGroup` または three の `AnimationMixer` で再生する。`compare.html` では両アバターが `bones: 1, duration: 3.00s` で同じポーズになるのが見える。

### ステータス

```
pnpm test          # 16 ファイル、107 テスト（新規 1）合格
pnpm build         # 10 パッケージ build green
```

### 学び

- Babylon の `Animation.targetProperty` は `.` でしか分割しない。`manager.targets[0].influence` のようなブラケット記法は理解されない。表情ウェイト用には表情ごとに `{ value: number }` ホルダを使い、`onBeforeRenderObservable` でマネージャに流し込む方式に。
- Babylon のアニメーションランタイムは `target[path] = value` で素朴に代入するため、`Object.defineProperty` 形式の accessor setter（`VrmLookAtQuaternionProxy` で使用）が儀式なしで動く。setter に到達する Quaternion インスタンスはフレーム再利用されるので保存前に `copyFrom` する。
- ブラウザの ESM import は URL でキャッシュされ続ける。一度 import エラーで誤ったモジュール形が解決されると、再ロードでも更新されない。デモではシム URL に `?v=mN` クエリを付けてキャッシュバスト。サフィックスをシム変更のたびに上げるのは見た目以上に面倒だが、サーバ側キャッシュヘッダなしでは唯一信頼できる手段。

## M4 — 完了内容

新パッケージ `packages/babylon-vrm-node-constraint/`（スコープ `@h-yanagawa/`）。VRMC_node_constraint サポートを追加: aim、rotation、roll constraint と three-vrm が使う依存関係対応マネージャ。

### Constraint クラス (`src/`)

- `VRMNodeConstraint.ts` — 抽象基底。`destination`/`source`/`weight`/`dependencies`/`setInitState()`/`update()` を持つ。
- `VRMAimConstraint.ts` — destination の選択ローカル軸（`PositiveX..NegativeZ`）が source のワールド位置を向くように回転。`babylon-vrm-core` の `setFromUnitVectorsToRef` を使う。
- `VRMRotationConstraint.ts` — `dstQ = restDst * (invRestSrc * curSrc)` を `weight` で slerp ブレンドし destination に適用。
- `VRMRollConstraint.ts` — swing-twist 分解。事前計算された delta で roll 軸を回転させ、from-to クォータニオンで swing をキャンセルし roll 成分のみ残す。
- `VRMNodeConstraintManager.ts` — 各 constraint の依存ツリーの destination を constraint 自身より先に再帰的に処理するトポロジカルソート。three-vrm を厳密にミラー。

### Loader まわり

- `VRMNodeConstraintLoaderExtension.ts` は `VRMC_node_constraint` 用の Babylon `IGLTFLoaderExtension`。注: 拡張は **ノード単位**（ドキュメントルートではなく）に存在する — 各 glTF ノードが `node.extensions.VRMC_node_constraint` を持ちうる。`onReady` で全ノードを歩き、解決された `_babylonTransformNode` に対し適切な種類の constraint を構築し、最後に `manager.setInitState()` を 1 度呼ぶ。
- `installVrmNodeConstraints.ts` が `beforeLoadVrmCaptureNodeConstraints()`（他パッケージと同じ observer-capture パターン）と、`scene.onBeforeRenderObservable` 上で `vrm.update(delta)` の後に `manager.update()` を繋ぐ小ヘルパ `attachVrmNodeConstraintsUpdate(scene, manager, vrm)` を公開する。

### テスト・デモ

- `src/tests/loadConstraints.integration.test.ts` が `VRM1_Constraint_Twist_Sample.vrm` をロードしてマネージャがゼロ件超で存在し、`update()` が例外を投げず動くことをアサート。
- compare デモは VRM フレーム更新後に `nodeConstraintManager.update()` を駆動し、`.vrma` 再生開始を次の 5 秒境界の壁時計に同期して両 iframe を同フレームで揃える。

### ステータス

```
pnpm test          # 17 ファイル、108 テスト（新規 1）合格
pnpm build         # 11 パッケージ build green
```

### M4 配線中に発覚した致命修正: シーンを right-handed に

Constraint 演算でワールド行列を読み始めた途端、Babylon 側で hips 周辺のスキニングが Y 反転して描画された（シャツ裾が反転、ショートパンツがウエストラインの上にある）。原因は constraint 式とは無関係で、Babylon のデフォルトシーンが left-handed なのに対し、glTF/VRM は right-handed で作成されること。Babylon の loader は mesh が正しく描画されるよう root にミラーを挟むが、その後段で行列分解を行うとミラーが漏れ出す。

修正: `loadVrmAsync` がデフォルトで `forceRightHandedSystem: true` を持ち、シーンが left-handed のままなら `scene.useRightHandedSystem = true` を設定する。`false` を渡せばオプトアウト可能（呼び出し側がすでに座標系を設定済みの場合のみ妥当）。

学び:

- `Babylon の Quaternion.multiplyToRef(b, result)` は `result = this * b` — three の `a.multiply(b)` (`a = a * b`) と一致する。three の `a.premultiply(b)` (`a = b * a`) は Babylon では `b.multiplyToRef(a, a)` になる。premultiply 全箇所を手で監査済み。
- 流用した VRMA サンプル (`VRM1_Constraint_Twist_Sample.vrm`) は aim+roll が中心（rotation constraint なし）なので、aim パスを重点的に検証した。

## M5 — 完了内容（部分）

新パッケージ `packages/babylon-vrm-springbone/`（スコープ `@h-yanagawa/`）。VRMC_springBone（髪・スカート物理）と、平面コライダおよび `inside` 包含フラグを導入する VRMC_springBone_extended_collider 拡張を追加。

### 実装範囲

- 3 種のコライダ形状 (`src/colliders/`):
  - `VRMSpringBoneColliderShapeSphere` — デフォルトで反発、`inside=true` で包含。
  - `VRMSpringBoneColliderShapeCapsule` — head→tail 軸への投影で head/tail/shaft の 3 ブランチを選ぶ。
  - `VRMSpringBoneColliderShapePlane` — 片側のみ、変換した法線方向の符号付き距離。
- `VRMSpringBoneCollider` は `TransformNode` に形状を組み合わせ、毎フレーム `colliderMatrix` を `world * Translation(offset)` として再構築する（注: Babylon の `a.multiplyToRef(b, dst) ⇒ dst = a * b` なので、`world` は **左** に置かなければ offset がワールド変換の *前* に焼き込まれてしまう。髪/スカートが視覚的に爆発したのを見て初めて気づいた）。
- `VRMSpringBoneJoint` — center 空間 tail での Verlet。stiffness、gravity、drag、hitRadius を扱い、結果の tail を `setFromUnitVectorsToRef` でローカル bone クォータニオンに戻す。
- `VRMSpringBoneManager` — 祖先歩行のトポロジカルソート（M4 のパターンを踏襲）。
- `VRMSpringBoneLoaderExtension` がドキュメントレベルの `VRMC_springBone` 拡張と、コライダごとの `VRMC_springBone_extended_collider` オーバーライドを読む。
- `installVrmSpringBones.ts` が M4 と揃える形で `beforeLoadVrmCaptureSpringBones()` を公開。

### ステータス

```
pnpm test          # 18 ファイル、109 テスト（新規 1）合格
pnpm build         # 12 パッケージ build green
```

`VRM1_Constraint_Twist_Sample.vrm` 相手にマネージャ構築はエンドツーエンドで動く。統合テストで `manager.joints.size > 0` と `manager.update(1/60)` が例外なく動くことを確認済み。

### ⚠️ 既知の問題: Verlet 数値が three-vrm と一致しない

デモで毎フレーム `manager.update(dt)` を呼ぶと、Babylon 側で髪/スカートの頂点が視覚的に爆発する（同じフィクスチャで three-vrm 側は問題なし）。compare デモはマネージャをロードするものの **`update()` を呼んでいない** — `examples/babylon-side.html` と `three-side.html` で `// re-enable once stable` を検索。統合テストはロード直後の VRM に対し `update(1/60)` を実行するが、three-vrm 参照値とは比較していない。

M5-bug で追うべき主犯候補:

- `Vector3.TransformNormalToRef` は three の `Vector3.transformDirection` のように normalize しない — 我々は明示的に 1 度 `normalize()` するが、内部ループに抜けがあるかも。
- ワールド↔center 空間の変換順序: three-vrm は center ノードのワールド行列の逆をキャッシュしている（`matrix.elements` の Proxy 経由 Matrix4InverseCache）。我々は呼び出しごとに遅延計算するため、three-vrm が前フレームのキャッシュ値を使う場面で *現在* の center 行列を使ってしまう。
- 末尾の aim/swing-twist クォータニオン構築が親変換の反対側にいる可能性。Babylon 側のアバターが外向きに爆発するのは、新しいクォータニオンが humanoid + constraint 更新で既に解決済みの親回転の *上に* 適用されている兆候。

修正方針は three-vrm との数値比較テスト: 同一シーンを両エンジンで構築し、1 フレーム動かして tail/quaternion を diff する。それが揃うまでマネージャは存在するがオプトイン状態（実験したい場合は自分で `manager.update(dt)` を呼ぶ）。

## M6 — 完了内容（Phase A.0、部分）

新パッケージ `packages/babylon-vrm-materials-mtoon/`（スコープ `@h-yanagawa/`）。野心的な「ShaderMaterial 第一」計画は 2 つに分割。今回のコミットは前半を着地:

### A.0 — PBR フォールバック + ロードパス（今回）

- `MToonMaterial` は Babylon の `PBRMaterial` を継承。約 30 個の MToon 固有プロパティ（`shadeColorFactor`、`matcapFactor`、`parametricRimColorFactor`、`outlineWidthMode`、`outlineWidthFactor`、`outlineColorFactor`、UV アニメーション一式）を three-vrm と同じ名前のインスタンスフィールドとして公開。表面はまだ素の PBR で描画されるが、データはクリーンに往復するので、表情バインドや将来の HDR-emissive multiplier パッケージ、外部利用者がすでに正しいフィールドを駆動できる。
- `MToonMaterialLoaderExtension` が `_loadMaterialAsync` を実装。各 glTF マテリアルが拡張リストに `VRMC_materials_mtoon` を含む場合に `MToonMaterial` を構築し、Babylon のデフォルトローダに標準 PBR フィールドを populate させた後、上から MToon JSON を被せる。`mtoonDebugMode` がスキーマのデバッグモード値を保持（Babylon の `PBRMaterial` がすでに数値の `debugMode` を持つので名前を変更）。
- `installMToonMaterials.ts` が M4/M5 のキャプチャヘルパに揃える形で `beforeLoadVrmCaptureMToonMaterials()` を公開。
- `color`、`emissive`、`shadeColorFactor`、`matcapFactor`、`parametricRimColorFactor`、`outlineColorFactor` のプロパティ名は three-vrm と完全に一致するので、M2 でアンロックされた no-op 状態の `VRMExpressionMaterialColorBind` が、表情バインドロジックが MToon を認識するよう修正されれば実値書き込みを始める（`babylon-vrm-core/src/expressions/...` に小さな修正が必要）。

### ステータス

```
pnpm test          # 20 ファイル、113 テスト（新規 2）合格
pnpm build         # 13 パッケージ build green
```

統合テストで `VRM1_Constraint_Twist_Sample.vrm` が `MToonMaterial` インスタンス（素の PBR ではなく）を生成すること、`shadingToonyFactor` / `outlineWidthMode` フィールドがスキーマから populate されること、`update(delta)` が UV アニメーションオフセットを進めることをアサート。

### A.1（保留）— 実トゥーンシェーダ

未対応:

1. `mtoon.vert/frag` の GLSL を Babylon シェーダチャンク (`#include<lightFragmentDeclaration>`、`lightFragment`、`bumpFragment`、`clipPlaneFragment`、`fogFragment`、`morphTargetsVertex`、`bonesVertex`) で移植。チャンクリストと include 順序は Babylon の `default.fragment.fx` を本マイルストーンの調査ノートに保存済み。
2. `MToonMaterial` の `PBRMaterial` ベースを、移植 GLSL を実行する `ShaderMaterial` に置き換える。defines (`OUTLINE`、`OUTLINE_WIDTH_SCREEN`、`USE_SHADEMULTIPLYTEXTURE`、`USE_MATCAPTEXTURE` 等) は `material.setDefine(name, bool)` で切り替え、Effect 再コンパイルを誘発する。
3. `mesh.clone(name, null, true, false)`（`Geometry` 共有）+ 裏面クローンマテリアルでアウトラインパス。Babylon ビルトインの `mesh.renderOutline` は MToon の `screenCoordinates` 幅モードをサポートしないので手書きが必要。
4. フレーム単位 UV 変換行列。各 MToon テクスチャに `mat3` uniform が要る — Babylon の `ShaderMaterial` は `Texture.getTextureMatrix()` を自動バインドしないので、loader 拡張が `scene.onBeforeRenderObservable` でリストを排出する。

GLSL 移植は規模が大きい（≈800 行 frag）ので、広い移植を進めるためこのコミットからは外した。

## M7 — 完了内容

互換 / 連携用の 2 パッケージ:

### `@h-yanagawa/babylon-vrm-materials-v0compat`

`VRMMaterialsV0CompatLoaderExtension` が VRM 0.x の `materialProperties` ブロックを Babylon の `onLoading` フックで VRMC_materials_mtoon 1.0 形状に書き換える（three-vrm の `beforeRoot` 本体をほぼ行単位でミラー、ホストライフサイクルだけ違う）。`order = -100` で動くので、その後の MToon と HDR-emissive 拡張は V1 入力のみを見る。

特筆:

- コンストラクタが `extensionsUsed` に即座に `KHR_texture_transform` を追加。three-vrm も同じ — 他の拡張が `extensionsUsed` を読む前に走らせる必要がある。
- `isGLTFExtension = false` で登録するので、Babylon が毎ロードで拡張をインスタンス化する（VRM 0.x はオプトイン拡張を宣言しない）。書き換えは `extensions.VRM` がなければクリーンに no-op。

### `@h-yanagawa/babylon-vrm-materials-hdr-emissive-multiplier`

`VRMC_materials_hdr_emissiveMultiplier` は仕様上アーカイブ済み。現代的な手段は `KHR_materials_emissive_strength`。拡張が各マテリアルで旧フィールドを検出し、`onLoading` でモダンキーに書き換え、Babylon 標準 PBR ローダに残りを任せる。ロードごとに 1 回 deprecation 警告を出力。

## M8 — 完了内容

`@h-yanagawa/babylon-vrm` umbrella パッケージ:

- 7 つの兄弟パッケージから全ての型とヘルパを再エクスポートし、利用者は `import { loadVrmAsync, BabylonVRM, MToonMaterial, VRMSpringBoneManager, ... } from '@h-yanagawa/babylon-vrm'` できる。
- `registerAllVRMLoaderExtensions()` が全 loader 拡張を仕様の必要順（V0 compat → HDR-emissive → core → animation → node-constraint → springbone → MToon）で登録。
- 統合テスト (`src/tests/umbrella.integration.test.ts`) がフィクスチャ VRM を `registerAllVRMLoaderExtensions()` + `loadVrmAsync` の組み合わせ 1 つでロードし、各サブシステム（`meta`、`humanoid`、`expressionManager`、`lookAt`、`firstPerson`）が populate されることをアサート。

### ステータス

```
pnpm test          # 21 ファイル、114 テスト合格
pnpm build         # 16 パッケージ build green
```

## M6.1 — 完了内容

`MToonMaterial` が `PBRMaterial` フォールバックから、移植 MToon GLSL パイプラインを動かす実 `ShaderMaterial` に昇格:

- **シェーダ** — `src/shaders/mtoon.vertex.fx` と `src/shaders/mtoon.fragment.fx` がテキストとして esbuild（`bin/build.mjs` が `.fx → text` を追加）と Vitest（パッケージごとの `vitest.config.ts` が小さな `enforce: 'pre'` プラグインを登録し、シェーダファイルを `export default <stringified source>` として読む）の両方でロードされる。`Effect.ShadersStore` への登録は `MToonMaterial` 構築時の最初に 1 度、`src/shaders/registerShaders.ts` 経由で行う。
- **スキニング + morph チャンク** — Babylon の `bonesDeclaration`/`bonesVertex` と morph-target チャンクを `#include<>` で取り込み、GPU スキニングと morph influence 差分演算を無料で得る。ShaderMaterial がバインド時に対応する `BonesPerMesh` / `NUM_BONE_INFLUENCERS` / `NUM_MORPH_INFLUENCERS` defines を自動注入する。
- **ライティング** — three-vrm は three の reflection-equation パターン（`<lights_fragment_begin>`/`<lights_fragment_end>` を経由する `RE_Direct_MToon`/`RE_IndirectDiffuse_MToon`）に依存するが、Babylon に該当物がない。Babylon フラグメントシェーダは手アンロールの per-light ループ（最大 4 ライト）で `vLightData{X}` / `vLightDiffuse{X}` / `vLightDirection{X}`（Babylon の `lightFragmentDeclaration` チャンクが出す uniform 名）を読む。`MToonMaterial._bindLights` が `onBindObservable` でシーン中の有効な `Light` を各 uniform スロットにパックする。
- **アウトラインパス** — `outlineWidthMode != 'none'` かつ `outlineWidthFactor > 0` のマテリアルでは、loader 拡張が各プリミティブで `Mesh.clone(name, parent, true, false)` を呼ぶ（`doNotCloneChildren=true` / `clonePhysicsImpostor=false` の組み合わせで Geometry を共有 → GPU メモリ二重化なし）。クローンには `MToonMaterial.clone()` で `isOutline = true` フラグ付きと `Material.ClockWiseSideOrientation` を適用し、裏面のみ描画する。頂点シェーダの `#ifdef OUTLINE` ブランチがワールド変換前にオブジェクト空間法線方向に押し出し、`gl_Position.z` を `1e-6 * w` だけずらしてサーフェスパスとの z-fighting を避ける（three-vrm と同じアンチアーティファクト技）。
- **UV アニメーション** — `MToonMaterial.update(delta)` が毎フレーム `uvAnimationScroll{X,Y}Offset` と `uvAnimationRotationPhase` を進め、フラグメントシェーダが `MTOON_USE_UV` 内でオプションのマスクテクスチャサンプリングゲートと共に適用する。
- **アウトライン統合テスト** — フィクスチャ VRM ロード後、`*_outline` メッシュ数が `isOutline` フラグ付き `MToonMaterial` インスタンス数と一致することをアサート。
- **デモ** — `examples/babylon-side.html` を `?v=m6` でキャッシュバスト、umbrella シム (`examples/babylon-shim.js`) に `Effect`、`ShaderMaterial`、`PBRMaterial`、`Material`、`Mesh`、`AbstractMesh`、`PointLight`、`SpotLight`、`Vector4`、`FreeCamera` を再エクスポート追加 — `MToonMaterial` が Babylon に届かせるすべて。

### ステータス（M6.1 完了後）

```
pnpm test          # 22 ファイル、119 テスト合格（todo 2）
pnpm build         # 16 パッケージ build green
```

## M5-bug — 解決

根本原因: `Babylon.Matrix.A.multiplyToRef(B, dst)` は Babylon の row-major / row-vector 規約で `dst = A * B` を生成し、A が *先* に B が後に適用される（three.js の column-vector `A.multiply(B)` とは逆のオペランド順序セマンティクス）。spring-bone joint は three のオペランド順序を逐語ミラーしていたので、合成された `worldSpaceInitialMatrixInv` は本来の `(parentWorld * initialLocalMatrix)^-1` ではなく `(initialLocalMatrix * parentWorld)^-1` になっていた。コライダの `world * Translation(offset)` も同じオペランド順序反転を持つ。

修正: `packages/babylon-vrm-springbone/src/VRMSpringBoneJoint.ts` と `packages/babylon-vrm-springbone/src/colliders/VRMSpringBoneCollider.ts` でオペランド入れ替え。新たなパリティハーネス (`packages/babylon-vrm-springbone/src/tests/joint.parity.test.ts`) が同一の bone+child リグを three-vrm と Babylon 移植の両方でロックステップ駆動し、4 シナリオ（垂直 bone、非軸対称 rest、アニメ親、center ノードあり）でクォータニオン一致を `1e-9` でアサート。

compare デモ (`packages/babylon-vrm-core/examples/babylon-side.html`) は再び `springBoneManager.update(dt)` を呼び、キャッシュバストクエリは `?v=m7` に上げた。

## M5-bug-2 — 解決（degenerate joint の NaN 汚染）

実 VRM をロードし始めた途端、もう 1 件の spring-bone 欠陥が出た: `VRM1_Constraint_Twist_Sample` の体の広範囲が原点に潰れる一方で、頭・手・シャツ中心は正常描画。

### 根本原因

一部の VRM（このフィクスチャ含む）は短い spring-bone チェーンを **constraint helper bone** (`J_Sec_*_TopsUpperLeg*`、`J_Sec_*_TopsUpperArm*`) に繋いでいる。あるフレームでは積分器が bone のワールド位置と完全に重なる `_nextTail` を生成し、次の正規化が `(0,0,0) / 0` を計算して `(NaN, NaN, NaN)` を出す。joint がその NaN を `bone.rotationQuaternion`（TransformNode のプロパティで Babylon の `Skeleton.prepare()` が毎フレーム読む）に書き戻し、GPU bone テクスチャがセッション残り全部汚染される。汚染された bone の子孫に重みを持つ頂点は NaN 行列で乗算されて原点にクリップアウトする。

汚染範囲には驚いた — Babylon は同じ TransformNode を保持するスケルトン同士で行列更新状態を共有するので、*別の* skin クラスタの bone も汚染される。

### 修正

`packages/babylon-vrm-springbone/src/VRMSpringBoneJoint.ts`:

1. **`update()` 内に 2 つの early-return** — `_nextTail - bonePos` ベクトルまたはその逆変換版が長さ 0 / 非有限のとき、`bone.rotationQuaternion = …` 書き込みをスキップ。1 フレーム分の degenerate がリグを永続的に汚染できないようにする。
2. **`setInitState()` で bone 回転を防御的に identity にスナップ** — joint が rest pose を取得する時点で既に非有限なら identity に戻す。実 VRM では複数のジョイントチェーンが共有 `onReady()` パスから構築され、1 つのチェーンが他チェーンの `setInitState()` 実行前に TransformNode を汚染する場合がある。このガードがないと汚染回転が `_initialLocalMatrix` に焼き込まれ、永遠に再生される。

### テスト

`packages/babylon-vrm-springbone/src/tests/joint.numerical.test.ts` に 2 件のリグレッションケース追加:

- `does not write NaN to the bone when the joint is degenerate at start of frame` — child が bone と共位置。
- `recovers when setInitState is called on a bone whose rotationQuaternion is already NaN` — joint 構築前に TransformNode が汚染済み。

### 診断インフラ

compare デモ (`packages/babylon-vrm-core/examples/compare.html` + `babylon-side.html` + `three-side.html`) にチェックボックスツールバーを追加。両 iframe に直接 URL フラグとして転送する。コードを編集せずに描画バグを二分探索できる: `wireframe`、`cull`（バックフェイスカル無効）、`invertY`、`noAnim`、`noMorph`、`noSkin`、`noVrmUpdate`、`showBones`、`colorByBone`、`cpuSkin`、`noBoneTexture`、`noConstraint`。`watchNaN` URL フラグもあり、`Quaternion.copyFromFloats` / `copyFrom` を最初の NaN で例外を投げるようにモンキーパッチする — 最終的に `VRMSpringBoneJoint.update` を指したスタックトレースの根拠となった。これらは安価で、次の移植バグも最後ではないだろうから、そのまま残してある。

### ステータス（M5-bug-2 完了後）

```
pnpm test          # 23 ファイル、125 テスト合格（todo 2）
pnpm build         # 16 パッケージ build green
```

## M6.2 — UV アニメーションパリティ + umbrella `loadVrmAsync`

three-vrm は MToon のフレーム単位 `update(delta)` を `VRM.update(delta)` の中から `vrm.materials` を歩いてダックタイピングで `material.update?.(delta)` を呼んで実行する。Babylon 移植は `MToonMaterial.update(delta)` メソッドをマテリアル自身に持っていたが、それを呼ぶ配線がなかったので UV アニメーションが進まなかった。

### 完了内容

- **`BabylonVRM` に `materials: UpdatableMaterial[]` フィールド**を追加。`BabylonVRM.update(dt)` がリグ/lookAt/expression 更新の後に各エントリの `update(delta)` を tick する。コレクションはダックタイプ (`{ update(delta): void }`) で、`babylon-vrm-core` は MToon パッケージに依存しない。
- **umbrella `babylon-vrm` パッケージが独自の `loadVrmAsync` をエクスポート**。`babylon-vrm-core` のものをラップする。`registerAllVRMLoaderExtensions()` を呼び、ロード中に生成された各 `MToonMaterial` を既存の `beforeLoadVrmCaptureMToonMaterials()` ヘルパでキャプチャし、リターン前に `vrm.materials` に追加。three-vrm の `VRMLoaderPlugin` + `vrm.update(delta)` フローをミラー。
- **`babylon-side.html` を `@h-yanagawa/babylon-vrm`（umbrella）に切替** — importmap に umbrella 自体と推移的に必要な全サブパッケージ (`materials-mtoon`、`materials-hdr-emissive-multiplier`、`materials-v0compat`) のエントリを追加。`?v=m17` でキャッシュバスト。
- **`three-side.html` も `@pixiv/three-vrm` の `VRMLoaderPlugin` に切替** — パリティ確保のため。以前は `VRMCoreLoaderPlugin` と手選択サブセットをロードしており、三側でも MToon（および UV アニメーション）が黙ってスキップされていた。今は両デモがそれぞれの umbrella plugin を使うので、機能の存在が対称になる。

### シェーダ修正

umbrella 経由で MToon ShaderMaterial パイプラインを繋ぐ最初の試みで潜在コンパイルエラーが露呈: フラグメントシェーダが `#include<lightFragmentDeclaration>[0..maxSimultaneousLights]` を StandardMaterial / PBRMaterial と同様に Babylon に展開させようとし、`#include<helperFunctions>` も使っていた。素の `ShaderMaterial` ではどちらも自動展開されないため、実ロードで GLSL が `vLightData0 undeclared` / `RECIPROCAL_PI redefinition` でエラーになった。

修正: `mtoon.fragment.fx` は per-light uniform を `#ifdef LIGHT{X}` ガード付きでインライン宣言（`MToonMaterial._refreshDefines` が出す defines と一致）し、自前の `RECIPROCAL_PI` を `#ifndef` でガードする。

### VRM フィクスチャアップグレード

compare デモは新しい `third_party/vrm-specification` git submodule（このマイルストーンで追加）から `VRMC_materials_mtoon_UV_Animation_Test` をロードする。アニメーショントラックは `test.vrma`（3 秒、腕下げ、spring-bone や UV-anim を運動させない）から `HipHopDancing.vrma` に切替 — `tk256ailab/fbx2vrma-converter` 経由で変換した 4.46 秒の Mixamo ダンス（再現性のため `tmp/fbx2vrma-converter/` にクローン、gitignored）。

### ステータス（M6.2 完了後）

```
pnpm test          # 23 ファイル、125 テスト合格（todo 2）
pnpm build         # 16 パッケージ build green
```

UV アニメーションが Babylon 側で再生される。視覚的差分が 2 つ残る（背景塗りが three 側の方が暗い、両アバター間でわずかな位置オフセット） — 次のポリッシュパスで追跡。

## 続け方

M0..M8 のメイン経路、M6.1（MToon shader 化）、M5-bug、M5-bug-2、M6.2 はすべて解決済み。残るは MVP 後の項目:

それ以降、**M9**（残ギャップが埋まり次第 `three-vrm-*` パッケージを削除）と **M10**（WebGPU パリティ用の NodeMaterial ベース MToon）も計画にあるが、明示的に MVP 後扱い。

残るマイルストーン全部に共通する繰り返しの落とし穴:

- Babylon シーンは right-handed でなければならない（loadVrmAsync がデフォルトで設定）。
- クォータニオンの premultiply は three.js と逆: three の `q.premultiply(p) ⇒ q = p * q` は Babylon では `p.multiplyToRef(q, q)` になる。
- **行列のオペランド順序も three.js と逆**: three の `A.multiply(B) = A*B`（column-vector で B が先、A が後）は Babylon では `B.multiplyToRef(A, dst)` — Babylon は row-major / row-vector 規約で `A.multiplyToRef(B, dst)` が A 先・B 後に適用される。移植コードの行列-行列乗算を全箇所監査せよ。
- `Vector3.TransformNormalToRef` は three の `transformDirection` のように normalize しない — 呼び出し側で 1 度 normalize する必要がある。
- Babylon の UMD バンドルは `TmpVectors` や `VertexBuffer` をエクスポートしない。我々のパッケージで必要ならグローバルに使わず、モジュールローカルなスクラッチや文字列リテラル kind 名を使う。
- ブラウザ ESM モジュールは URL でずっとキャッシュされる。シム変更時はキャッシュバストのため import-map パスに `?v=mN` を付ける。

## M6.3 — ライティングパリティ、ガンマ、法線符号回避

目的: `compare.html` で既存の VRM 1.0 サンプルに対し、three 側と Babylon 側の見た目差を埋める。これまで体は暗赤茶色のシルエットで描画されていたのに対し、three は明るい白で描画していた。調査で 4 つの独立した問題を分離した。

### 変更点

1. **HemisphericLight を ambient irradiance に折り畳んだ**。以前は per-light ループ内で hemi ライトを偽 directional としてパックしており、代用の `lightDir` が真下を向くためカメラ向き面で `dotNL` がほぼゼロになっていた。今は `hemi.diffuse * hemi.intensity` を CPU 側アキュムレータに合算して `vAmbientColor` として push する。three-vrm の `RE_IndirectDiffuse_MToon` で ambient + hemi が `irradiance` に流れる構造をミラー。直接光スロットには directional / point / spot のみを入れる。(`MToonMaterial._pushUniformsDirect`、`packLight`)
2. **間接拡散の式を簡略化**。フラグメントシェーダは `vAmbientColor * BRDF_Lambert(diffuseColor)` をしており、three のパイプラインに対し π で二重に割っていた。今は `vAmbientColor * diffuseColor.rgb` で、`vAmbientColor = 0.4` で影側 40% グレーになり、π 相殺後の three の `AmbientLight(0.4)` と一致する。(`shaders/mtoon.fragment.fx`)
3. **フラグメント出力で linear → sRGB ガンマ**。Babylon の `ShaderMaterial` は image-processing post-stack を経由しないので、シェーダは linear RGB を書き、canvas は sRGB として表示する — 一様な暗化として現れる。今は `gl_FragColor` の前に `pow(col, 1/2.2)` するので、three のデフォルト `outputColorSpace = SRGBColorSpace` と一致。(`mtoon.fragment.fx`)
4. **法線符号回避**。上記 3 つを修正しても、体はカメラ向き面が依然として陰側で描画された。`dbgNormal` でピクセルプローブすると、体/顔/髪/目すべての法線が three 側の ×−1 になっていた。生 NORMAL アクセサのバイト、体メッシュのワールド行列（identity）、各 bone 行列の 3×3 determinant（+1）はすべて両側一致するのに、ラスタライズされた `vNormalW` は反転して出てくる。Babylon の `useRightHandedSystem=true` glTF import のどの段で反転が入るのかは未だ不明。突き止めるまで頂点シェーダに新たに `MToonMaterial.negateNormal` boolean（デフォルト `true`）でゲートする `NEGATE_NORMAL` define を入れて、three-vrm のライティング規約に揃える。compare デモはこの切替を `raw normal (babylon, no negate)` チェックボックスとして公開し、リビルドなしで A/B 比較できる。
5. **アウトラインパスを loader レベルで無効化**。クローンしたアウトライン mesh が裏面リングを生む代わりに、シルエットを `outlineColorFactor` で塗りつぶしていた。アウトラインマテリアルの `backFaceCulling=false` で両面が暗いアウトライン色で描画されることが原因と判明。`_maybeAttachOutline` を early-return にして実装は早期 return の後ろに残し、次のパスで対応。アウトラインの on/off トグルと正しいカリング修正は M6.4 で。

### compare.html デモ整理

- `cpu skin`、`no morph`、`invert Y`、`no vrm.update` のトグルとその配線を削除 — 直近の調査で load-bearing でないと判明、ツールバーのノイズだった。
- `dbg normal` を追加（既存だが両側対応 — three 側は `<skinnormal_vertex>` を使ってワールド空間 `0.5 + 0.5 * N` を出す小さなカスタム `ShaderMaterial` を描画し、Babylon の `mtoonDebugMode='normal'` 出力と一致）。
- `dbg lit/shade (babylon)` を追加 — 全 MToon マテリアルを `litShadeRate` debug モードに切替。
- `raw normal (babylon, no negate)` を追加 — `negateNormal` 回避を無効化してハック非適用法線を比較できる。（デフォルト OFF → ハック適用 → three 側と一致。）
- `globalThis.__demo` に対応する `globalThis.__three` ミラーを追加。デバッグプローブが per-query で計装せず three 側のシーン/カメラ/VRM に到達できる。
- Vite シェーダプラグインが `.fx` / `.vert` / `.frag` 変更時にモジュールグラフを invalidate する (`handleHotUpdate`)。`registerShaders.ts` フックが active シーンを歩いて Effects を解放し、全 MToon マテリアルを dirty にして次のバインドで新しく import されたソース文字列に対し新規 GL コンパイルがトリガされる。

### 検証

- `compare.html`（デフォルト、トグルなし）: three と Babylon が同じ Constraint Twist Sample T-pose を、シャツ/ショートパンツ/肌色まで一致して表示。体のシェーディングシルエットは暗赤茶ではなく明るい白で読める。
- `compare.html?dbgNormal=1`: `negateNormal` ハック ON 時、すべての測定プローブ点（胸、目、髪、後頭部）でワールド空間法線が一致。`?rawNormal=1` だと法線がちょうど three の ×−1。
- `compare.html?dbgShade=1`: 両側が `litShadeRate` debug ブランチを公開。前向き面でシェーディング係数がよく一致、傾斜面で微差は残るが lit 画像で目視には現れない。

### 既知の追跡項目

- **法線符号根本原因**。疑い領域: Babylon の glTF loader が `useRightHandedSystem=true` 下で bind matrix / inverse-bind matrix を消費し bone テクスチャに流す経路。突き止めるまで `MToonMaterial.negateNormal` はデフォルト true で出荷。
- **アウトラインパス**。現在 early-return 中。`sideOrientation=ClockWise + backFaceCulling=true` のクローンメッシュアプローチでは初手でシルエットリングが出なかった — Babylon が RH モードのクローンメッシュで `sideOrientation` をどう解決するかをよく見る必要がある。
- **ライト強度規約**。`compare.html` は今 `hemi.intensity = 0.4`（π なし）と `dir.intensity = π` を使い、π 相殺後の three の `AmbientLight(0.4) + DirectionalLight(π)` をミラーする。これをデモ HTML のコメントに正式化すべき（口伝にしない）。

### 触ったファイル

- `packages/babylon-vrm-materials-mtoon/src/MToonMaterial.ts` — `negateNormal` フィールド、hemi → ambient 折り畳み、`vAmbientColor` / `vEyePosition` の push 順序。
- `packages/babylon-vrm-materials-mtoon/src/shaders/mtoon.vertex.fx` — `NEGATE_NORMAL` define ゲート。
- `packages/babylon-vrm-materials-mtoon/src/shaders/mtoon.fragment.fx` — 間接式、sRGB ガンマ、`DEBUG_DOTNL` debug ブランチ。
- `packages/babylon-vrm-materials-mtoon/src/shaders/registerShaders.ts` — シェーダ編集時に Effects を解放しマテリアルを dirty にする HMR フック。
- `packages/babylon-vrm-materials-mtoon/src/MToonMaterialLoaderExtension.ts` — outline `_maybeAttachOutline` を early-return。
- `packages/babylon-vrm-core/examples/compare.html` — ツールバー整理、新 `dbgNormal` / `dbgShade` / `rawNormal` トグル、three 側 `__three` グローバル。
- `packages/babylon-vrm-core/examples/vite.config.js` — シェーダファイル用の `handleHotUpdate`。

## M6.4 — アウトラインパス（gl_FrontFacing でカル）+ デバッグトグル

アウトラインパスを再有効化。M6.3 のクローンメッシュアプローチではアウトラインメッシュをアタッチできていたが、Babylon の `Material.sideOrientation = ClockWiseSideOrientation` setter が `useRightHandedSystem=true` 下でクローン `ShaderMaterial` に効かない — プローブで確認: 代入後にプロパティを読み返すと `null`、GL はシーンデフォルト winding にフォールバックして両面が暗い `outlineColorFactor` で描画され、シルエットが洪水状態だった。

代わりにシェーダ駆動のカルへ切替: `mtoon.fragment.fx` は今こう始まる

```glsl
#ifdef OUTLINE
if (gl_FrontFacing) discard;
#endif
```

クローンしたアウトラインメッシュはホストとジオメトリを共有するので、その前面三角形こそ落としたいもの。これにより Babylon の `sideOrientation` 配線への依存が完全になくなる。`MToonMaterialLoaderExtension._maybeAttachOutline` は `outlineMat.backFaceCulling = false`（裏面が生き残るよう）にし、`sideOrientation` 設定をスキップする。

ついでに `MToonMaterial.negateNormal` の A/B テストで、修正済みアウトライン + ライティング下では **非反転** パスの方が視覚的に three 側に一致することが分かった。デフォルトを `false` に切替、デモトグル名も `rawNormal`（オプトイン raw）から `negateNormal`（オプトイン ハック）に改名し、ツールバー未チェック状態が視覚的に正しい構成に着地するように。ハックは引き続き根本原因調査用に利用可能。

### compare.html デモトグル

- `hide outline (babylon)` — 各 `*_outline` クローンに `mesh.isVisible=false` を設定。
- `solid outline (babylon, debug)` — 各アウトラインマテリアルを `outlineColorFactor=(1,0,0)` と `outlineLightingMixFactor=0` で塗り直し、シルエットリングが体に対し明るい赤で出る。カルが本当に前面を切ってリングだけ残すかを素早く目視確認できる。
- `negate normal (babylon)` — レガシー法線符号回避用のオプトイン切替（デフォルト OFF）。

### 触ったファイル

- `packages/babylon-vrm-materials-mtoon/src/shaders/mtoon.fragment.fx` — `OUTLINE` ブロックが `gl_FrontFacing` フラグメントを discard。
- `packages/babylon-vrm-materials-mtoon/src/MToonMaterialLoaderExtension.ts` — アウトラインマテリアルが `sideOrientation` を触らなくなり、カル無効でシェーダ側 discard が両面に効くように。
- `packages/babylon-vrm-materials-mtoon/src/MToonMaterial.ts` — `negateNormal` デフォルトを `false` に反転。
- `packages/babylon-vrm-core/examples/compare.html` — アウトライン / negate-normal ツールバー項目。

## M6.5 — Indirect-PI 復元 + unlit ベース拡散パリティチェック

M6.4 後、Babylon 側が three より微妙に明るく見えた。M6.3 の indirect 式 `vAmbientColor * diffuseColor.rgb` は three の `irradiance * BRDF_Lambert(diffuseColor) = ambient * (1/π) * lit` に対し 3.14× 強すぎた。`BRDF_Lambert` 割り算を落とす動機になった元の「Babylon が暗すぎる」苦情は、indirect の数学ではなく、アウトラインメッシュがシルエットを `outlineColorFactor` で洪水していたからだったと判明。アウトラインが薄リング（M6.4）に戻ったので PI 係数を戻す:

```glsl
vec3 indirectDiffuse = vAmbientColor * BRDF_Lambert(diffuseColor.rgb);
```

残る lit モード差分がベース拡散の問題（sRGB / テクスチャ解釈等）でないことを検証するため、`DEBUG_UNLIT` ブランチを「litFactor を出す」から「litFactor × baseColorTexture × ガンマ を出す」にアップグレードし、three の `?unlit=1` は各 MToon マテリアルを同じ `map` + `color` の `MeshBasicMaterial` に差し替えるようにした。額/唇/腕の肌/太もも/シャツのピクセルプローブで両側 ±1 RGB 内で一致。`cheek` だけ Babylon 側で −12 の差があるが、これはそのプローブ位置でのテクスチャサンプリング整合のアーティファクトに見え、数学差ではない。結論: ベース拡散はすでに正しい。残る lit モード差分はシェーディングランプ（`shadingShift` / `shadingToony` / hemi-vs-ambient ミックス）にあり、必要なら次パスで追う。

### 触ったファイル

- `packages/babylon-vrm-materials-mtoon/src/shaders/mtoon.fragment.fx` — indirect で `* BRDF_Lambert(diffuseColor.rgb)` を復元、`DEBUG_UNLIT` をベースカラーテクスチャサンプル + ガンマエンコードに更新。
- `packages/babylon-vrm-core/examples/compare.html` — three 側 `?unlit=1` で MeshBasicMaterial に差し替え。

## M5.1 — Spring-bone joint settings の undefined-vs-default 修正

ダンスアニメーション中、Babylon 側で一部の髪 joint が目に見えて動かない問題があった。診断のため `compare.html` に 2 つのプローブヘルパを追加:

- `globalThis.__probeSpringBonesThree(filter)`
- `globalThis.__probeSpringBonesBabylon(filter)`

両者は `vrm.springBoneManager.joints` を歩き、joint ごとに `{ name, parent, world }` を名前ソートで返す。シンプルな playwright ループで t と t+1s に両側のスナップショットを撮り、joint ごとの Δworld 量を報告する。これで Babylon Δ が three の何分の一かしかない 4 つの髪 joint が即座に浮上した:

```
J_Sec_Hair3_11   three Δ=0.203  babylon Δ=0.092
J_Sec_Hair3_12   three Δ=0.226  babylon Δ=0.067
J_Sec_Hair4_11   three Δ=0.344  babylon Δ=0.135
J_Sec_Hair4_12   three Δ=0.355  babylon Δ=0.070
```

2 つ目のプローブで `settings` フィールドを調べると `gravityPower: undefined`（他 joint は `0.1`）。`VRMSpringBoneJoint.update` を辿る:

```glsl
_v3B.copyFrom(this.settings.gravityDir).scaleInPlace(this.settings.gravityPower * delta);
```

`undefined * delta = NaN`、`_v3B` にスケールされ `_nextTail` に伝播。M5-bug-2 で追加した post-Verlet NaN ガードが update から early-return し、4 joint が毎フレーム静かに freeze。

根本原因は `VRMSpringBoneLoaderExtension` にあった: 各 `VRMC_springBone` joint setting をキー単位で `undefined` チェックなしにコピーしていたので、ソース VRM が省略したオプション仕様フィールドが `defaultVRMSpringBoneJointSettings()` ベースラインを `undefined` で上書きしていた。修正: ソースで non-null のキーのみ代入する。

修正後、同じプローブで 4 joint すべてが ~0.1–0.2 m/s 範囲で動き、three のオーダーと一致。

### 触ったファイル

- `packages/babylon-vrm-springbone/src/VRMSpringBoneLoaderExtension.ts` — joint settings オブジェクトに存在するキーのみ代入してデフォルトを生かす。
- `packages/babylon-vrm-core/examples/compare.html` — `__probeSpringBonesThree` / `__probeSpringBonesBabylon` ヘルパ。

## M3.1 — Hips 平行移動のリターゲットスケール

Babylon 側がアニメ最初のフレームから three より ~0.12 m 高い位置で動いていた。根本原因プローブ (`__probeHumanoidThree` / `__probeHumanoidBabylon`) で全 humanoid bone が同じ垂直 delta だけオフセットされていた:

```
hips    Δy=+0.121
spine   Δy=+0.122
chest   Δy=+0.123
head    Δy=+0.123
```

`noAnim=1` では bone 単位完全パリティだったので、問題は VRM rest pose ではなく `.vrma` 再生パスにあった。three-vrm の `createVRMAnimationClip` は hips 平行移動トラックを `humanoid.normalizedRestPose.hips.position[1] / animation.restHipsPosition.y` でスケールしてからリグにバインドする — 1 つのモデルの hip 高さ向けに作られたアニメを現アクティブアバターの hip 高さにリターゲットする。Babylon 側 `createVRMAnimationGroup` は生の平行移動値をそのままバインドしていたので、より背の高いスタンドイン向けに作られたアニメで hips が浮き上がっていた。

three のスケールステップをミラーして修正。修正後、同じプローブで hips Δy ≈ 3 mm、head Δy ≈ 3 mm、leftFoot Δy ≈ 2 mm — 残差はクロスエンジンのフレーム評価ジッターの想定範囲で、系統的オフセットではない。

### 触ったファイル

- `packages/babylon-vrm-animation/src/createVRMAnimationGroup.ts` — Animation を group に追加する前に hips 平行移動トラック値に `humanoidHipsY / animationHipsY` スケールを適用。
- `packages/babylon-vrm-core/examples/compare.html` — `__probeHumanoidThree` / `__probeHumanoidBabylon` デバッグヘルパ。

## compare.html — サイドバーレイアウト + VRM ピッカー

ツールバーは横一列の単一 flex 行で上部に並んでおり、デバッグトグルを追加するたびにオーバーフローしていた。ページを `220px 1fr 1fr` グリッドに再構成: 左サイドバーに全コントロール、右に既存の 2 つの描画ペイン。

サイドバーグループ:

- **VRM** — フィクスチャ URL の `<select>`。既存の Twist sample と spec-samples の VRM（Seed-san、UV-anim test、expression overrides）を含む。選択は `?vrm=` で永続化される。手貼り URL も受理: リストにない `?vrm=…` 値は最初のロードで `(custom) …` オプションとして追加される。
- **General** — wireframe / no cull / no anim / no skin / show bones / color by bone（両側に適用）。
- **Material debug** — unlit / dbg normal / dbg lit/shade（両側に適用）。
- **Babylon-only** — no bone texture / no constraint / negate normal / hide outline / solid outline (debug)。Babylon ペインのみ意味があるので、上のクロスサイドフラグが明らかに対称的に保たれるよう分離。

両側のスクリプトはハードコードパスではなく `flags.vrmUrl` を読むようになったので、ドロップダウンを切り替えるとページが新フィクスチャでリロードされる。

2 つ目のドロップダウン（**VRMA**）も VRM ピッカーの隣に追加。テストハーネスがソース編集なしで Mixamo Hip-Hop ダンスとより短い `test.vrma` フィクスチャを切り替えられる。両ピッカーは同じ `wireSelect(selectId, urlParam)` ヘルパを共有し、初回遭遇時にカスタム URL を `(custom) …` オプションとして追加する。
