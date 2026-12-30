#!/bin/bash
set -e
SDK=/workspace/sdk
BT=$SDK/bt36/android-16
AAPT2=/workspace/sdk/bin/aapt2
ALIGN=/workspace/sdk/bin/zipalign
AJAR=$(find $SDK/plat -name android.jar | head -1)
P=/workspace/ledger_apk
OUT=$P/out
# 发布仓库（GitHub 主仓库 + Gitee 镜像），可用环境变量覆盖，或直接改这里
UPD_OWNER="${UPD_OWNER:-grgwhi}"
UPD_REPO="${UPD_REPO:-pocket-ledger}"
UPD_GITEE_OWNER="${UPD_GITEE_OWNER:-kak007}"   # Gitee 镜像账号（与 GitHub 账号不同）
rm -rf $OUT && mkdir -p $OUT/gen $OUT/classes $OUT/dex
# 版本号单一来源：AndroidManifest 的 versionName
VN=$(grep -o 'versionName="[^"]*"' $P/AndroidManifest.xml | head -1 | cut -d'"' -f2)
VC=$(grep -o 'versionCode="[^"]*"' $P/AndroidManifest.xml | head -1 | cut -d'"' -f2)
echo "== version: $VN ($VC)"
VMAJ=${VN%%.*}   # 文件名用主版本号，小写 v：口袋账本v56.apk
NAME="口袋账本v$VMAJ.apk"
# v2 架构：使用 pocket_ledger_v2 的构建产物
cd /workspace/pocket_ledger_v2 && node scripts/build.js /workspace/ledger_apk/assets/index.html
rm -rf $P/assets/mlkit-google-ocr-models
cp -r /workspace/mlk/aar-assets/assets/mlkit-google-ocr-models $P/assets/ 2>/dev/null || true

echo "== aapt2 compile"
$AAPT2 compile --dir $P/res -o $OUT/res.zip

echo "== aapt2 link"
$AAPT2 link -o $OUT/base.apk -I $AJAR --manifest $P/AndroidManifest.xml \
  -R $OUT/res.zip --java $OUT/gen -A $P/assets \
  --min-sdk-version 24 --target-sdk-version 34 --version-code $VC --version-name $VN \
  --auto-add-overlay

echo "== javac"
LIBS_CP=$(ls /workspace/mlk/jar/*.jar | tr '\n' ':')
javac -nowarn -source 8 -target 8 -bootclasspath $AJAR -cp "$AJAR:$LIBS_CP" -d $OUT/classes \
  $(find $P/src $OUT/gen -name '*.java') 2>&1 | grep -v 'bootstrap class path\|options' || true

echo "== d8"
$BT/d8 --lib $AJAR --min-api 24 --release --output $OUT/dex $(find $OUT/classes -name '*.class') /workspace/mlk/jar/*.jar

echo "== pack dex"
cp $OUT/base.apk $OUT/unsigned.apk
cd $OUT/dex && zip -q $OUT/unsigned.apk classes*.dex
rm -rf $P/lib && mkdir -p $P/lib/arm64-v8a $P/lib/armeabi-v7a
cp /workspace/mlk/jni/arm64-v8a/libmlkit_google_ocr_pipeline.so $P/lib/arm64-v8a/
cp /workspace/mlk/jni/armeabi-v7a/libmlkit_google_ocr_pipeline.so $P/lib/armeabi-v7a/
cd $P && zip -q -r $OUT/unsigned.apk lib/

echo "== zipalign"
$ALIGN -f 4 $OUT/unsigned.apk $OUT/aligned.apk

echo "== keystore"
KS=/workspace/keys/ledger.jks
if [ ! -f $KS ]; then
  mkdir -p /workspace/keys
  keytool -genkeypair -keystore $KS -alias daji -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass daji123456 -keypass daji123456 -dname "CN=DaJi, OU=Ledger, O=DaJi, C=CN" >/dev/null 2>&1
fi

echo "== sign"
$BT/apksigner sign --ks $KS --ks-key-alias daji --ks-pass pass:daji123456 --key-pass pass:daji123456 \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out $OUT/$NAME $OUT/aligned.apk

echo "== verify"
$BT/apksigner verify --print-certs $OUT/$NAME | head -6
ls -la $OUT/$NAME
# 生成 update.json（应用内检查更新用）
python3 $P/mkupdate.py "$OUT/$NAME" "$VN" "$VC" "$UPD_OWNER" "$UPD_REPO" "$UPD_GITEE_OWNER"
echo "== update.json"
cat "$OUT/update.json"

# 交付到 /sdcard/ai（=/workspace/mounts/ai），只保留最新一个版本包
DEST=/workspace/mounts/ai/01-口袋账本   # 整理后的交付目录
mkdir -p "$DEST"
if [ -d "$DEST" ]; then
  rm -f "$DEST"/口袋账本.apk "$DEST"/口袋账本v*.apk "$DEST"/口袋账本V*.apk "$DEST"/update.json
  cp "$OUT/$NAME" "$DEST/$NAME"
  cp "$OUT/update.json" "$DEST/更新清单.json"
  echo "== delivered: $DEST/$NAME (+ 更新清单.json)"
  ls -l "$DEST/$NAME" "$DEST/更新清单.json"
fi
