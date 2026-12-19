#!/usr/bin/env bash
# fetch_exercise_vendor.sh — 長者體操（exercise/）用到的第三方檔案：重新下載並核對雜湊（2026-12-11）
#   MediaPipe tasks-vision 1.3.0（Apache-2.0，npm 官方套件）→ exercise/vendor/tasks-vision-1.3.0/
#   Pose Landmarker lite 模型（Google MediaPipe）→ exercise/models/pose_landmarker_lite.task
#   12-12 去背第二版加：Pose Landmarker full（大一號，去背選項 big）、Selfie Segmenter（專門去背模型，去背選項 selfie）
# 雜湊是 12-11 下載時記下的；npm 套件另外和 npm 登記的 shasum 核對過（b93058b2614054ca74ea2cae3539704e1a2dc866）。
# 檔案很大（wasm 約 15MB、模型約 6MB），不進 git 也能用這支重建（還原手冊）。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

TGZ_URL="https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.3.0.tgz"
TGZ_SHA="3cd0ef3e0e24d772580eb79c021c971d6efa0f8406bd72ae0c5b46acc9209e7a"
MODEL_URL="https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task"
MODEL_SHA="59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"
FULL_URL="https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task"
FULL_SHA="4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad"
SELFIE_URL="https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite"
SELFIE_SHA="191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b"

curl -sSfL -o "$TMP/tv.tgz" "$TGZ_URL"
echo "$TGZ_SHA  $TMP/tv.tgz" | sha256sum -c -
curl -sSfL -o "$TMP/pose.task" "$MODEL_URL"
curl -sSfL -o "$TMP/pose_full.task" "$FULL_URL"
curl -sSfL -o "$TMP/selfie.tflite" "$SELFIE_URL"
for pair in "$MODEL_SHA  $TMP/pose.task" "$FULL_SHA  $TMP/pose_full.task" "$SELFIE_SHA  $TMP/selfie.tflite"; do
  echo "$pair" | sha256sum -c - || {
    echo "模型雜湊不同：Google 的 latest 可能換版了，確認新版可用後再更新這裡的雜湊" >&2; exit 1; }
done

mkdir -p "$TMP/pkg"
tar -xzf "$TMP/tv.tgz" -C "$TMP/pkg"
V="$ROOT/exercise/vendor/tasks-vision-1.3.0"
mkdir -p "$V/wasm" "$ROOT/exercise/models"
cp "$TMP/pkg/package/vision_bundle.mjs" "$TMP/pkg/package/LICENSE" "$V/"
cp "$TMP/pkg/package/wasm/vision_wasm_internal.js" "$TMP/pkg/package/wasm/vision_wasm_internal.wasm" "$V/wasm/"
cp "$TMP/pose.task" "$ROOT/exercise/models/pose_landmarker_lite.task"
cp "$TMP/pose_full.task" "$ROOT/exercise/models/pose_landmarker_full.task"
cp "$TMP/selfie.tflite" "$ROOT/exercise/models/selfie_segmenter.tflite"
echo "完成：$V、$ROOT/exercise/models/（pose lite、pose full、selfie segmenter）"
