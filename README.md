# 行きたい場所の地球儀

「行きたい」と思った場所を、暗い地球儀にオレンジのピンで残す、自分専用のメモアプリ（PWA）。

- `npm install` → `npm run dev` で起動
- `npm run build` で公開用、`npm run build:preview` で確認用（HTML 1ファイル）を作る
- `npm run cities` で街の候補データを作り直す
- `npm run geo` で `src/data/` の地図・都市データを作り直す

## 出典

- 地図・都市：[Natural Earth](https://www.naturalearthdata.com/)（パブリックドメイン）
- 街の候補：[GeoNames](https://www.geonames.org/)（CC BY 4.0、加工して使用）
- 日本の市区町村：[Geolonia 住所データ](https://github.com/geolonia/japanese-addresses)（CC BY 4.0、加工して使用）
- 検索：[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)、[Nominatim](https://operations.osmfoundation.org/policies/nominatim/)
