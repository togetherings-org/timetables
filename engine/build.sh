#!/bin/bash
# Builds FET's command-line version (fet-cl) for the browser: engine/built/fet-cl.js and fet-cl.wasm.gz.
#
#   engine/build.sh [WORK_FOLDER]      (default: engine/.work; about 1.5 GB)
#
# For Ubuntu 24.04, with: sudo apt-get install emscripten qt6-base-dev ninja-build nodejs npm git
# FET's largest file (generate.cpp) needs more than 6 GB of memory to compile: with less, add swap.
set -euo pipefail

ENGINE=$(cd "$(dirname "$0")" && pwd)
WORK=${1:-$ENGINE/.work}
QT_VERSION=6.4.2          # the same as Ubuntu 24.04's qt6-base-dev, whose moc and rcc are used
JOBS=${JOBS:-2}
mkdir -p "$WORK"
WORK=$(cd "$WORK" && pwd)

# 1. Emscripten: a private copy of Ubuntu's, with the launchers and the folder layout Qt looks for.
export EMSDK=$WORK/emsdk EM_CACHE=$WORK/emcache
EM=$EMSDK/upstream/emscripten
if [ ! -x "$EM/emcc" ]; then
	mkdir -p "$EMSDK/upstream" "$EM_CACHE"
	cp -rL /usr/share/emscripten "$EM"
	for tool in emcc em++ emar emranlib emcmake emconfigure emmake embuilder em-config; do
		printf '#!/bin/sh\nexec python3 %s/%s.py "$@"\n' "$EM" "$tool" > "$EM/$tool"
		chmod +x "$EM/$tool"
	done
	sed -i -e "s#^EMSCRIPTEN_ROOT.*#EMSCRIPTEN_ROOT = '$EM'#" -e "s#^NODE_JS.*#NODE_JS = '$(command -v node)'#" \
		-e "s#^FROZEN_CACHE.*#FROZEN_CACHE = False#" "$EM/.emscripten"
	echo "EMSCRIPTEN_ROOT = emsdk_path + '/upstream/emscripten'" > "$EMSDK/.emscripten"
	(cd "$EM" && npm install --no-save --silent acorn@8.14.0)
fi
export EM_CONFIG=$EM/.emscripten PATH=$EM:$PATH

# 2. Qt's core library, without threads (threads need special headers from the web server).
if [ ! -f "$WORK/qt/lib/libQt6Core.a" ]; then
	[ -d "$WORK/qtbase" ] || git clone --quiet --depth 1 --branch "v$QT_VERSION" https://github.com/qt/qtbase "$WORK/qtbase"
	mkdir -p "$WORK/qt"
	(cd "$WORK/qt" && "$WORK/qtbase/configure" -xplatform wasm-emscripten -qt-host-path /usr -static -release \
		-no-gui -no-widgets -no-dbus -nomake examples -nomake tests -no-feature-thread -no-feature-network \
		-no-feature-sql -no-feature-testlib -no-feature-concurrent -no-feature-icu \
		-- -DQT_HOST_PATH_CMAKE_DIR=/usr/lib/x86_64-linux-gnu/cmake > configure.log 2>&1) || { tail -40 "$WORK/qt/configure.log"; exit 1; }
	ninja -C "$WORK/qt" Core > "$WORK/qt/build.log" 2>&1 || { tail -40 "$WORK/qt/build.log"; exit 1; }
fi

# 3. FET, unchanged: the files its own src-cl.pro lists, and our compat/ folder.
SRC=$ENGINE/fet/src
OBJ=$WORK/obj
rm -rf "$OBJ" && mkdir -p "$OBJ"
DEFINES="-Dmain=fetMain -DFET_COMMAND_LINE -DQT_NO_FOREACH -DQT_NO_JAVA_STYLE_ITERATORS -DQT_NO_LINKED_LIST -DQT_STRICT_ITERATORS -DQT_NO_KEYWORDS -DQT_NO_DEBUG -DQT_CORE_LIB"
export CXX_OPTIONS="-O2 -std=c++17 -w $DEFINES -ffile-prefix-map=$ENGINE=engine -ffile-prefix-map=$WORK=work \
	-I$ENGINE/compat -I$SRC/engine -I$SRC/cl -I$OBJ -I$WORK/qt/include -I$WORK/qt/include/QtCore \
	-I$WORK/qtbase/include -I$WORK/qtbase/include/QtCore -I$WORK/qtbase/mkspecs/wasm-emscripten" OBJ
for header in $(grep -l Q_OBJECT "$SRC"/engine/*.h "$SRC"/cl/*.h); do
	/usr/lib/qt6/libexec/moc $DEFINES -I"$SRC/engine" -I"$SRC/cl" "$header" -o "$OBJ/moc_$(basename "$header" .h).cpp"
done
compile() { em++ -c $CXX_OPTIONS "$1" -o "$OBJ/$(basename "$1" .cpp).o"; }
export -f compile
echo "Compiling FET $(cat "$ENGINE/fet/VERSION")"
compile "$SRC/engine/generate.cpp"      # alone, because of the memory it needs
{
	echo "$ENGINE/compat/entry.cpp"
	sed -n '/^SOURCES/,/^$/p' "$SRC/src-cl.pro" | grep -oE '(engine|cl)/[a-z_]+\.cpp' | grep -v 'engine/generate.cpp' | sed "s#^#$SRC/#"
	ls "$OBJ"/moc_*.cpp
} | xargs -P "$JOBS" -I{} bash -c 'compile "$1"' _ {}

mkdir -p "$ENGINE/built"
# one-caller-inline-max-function-size: without a limit, the last step (wasm-opt) puts functions with one caller inside it,
# which made FET's main solving function so large that Chrome needed about 2 GB of memory to optimize it: phones closed
# the page. tests/test_engine.py checks the size of the largest function.
em++ -O2 -s BINARYEN_EXTRA_PASSES=--one-caller-inline-max-function-size=100 $(ls "$OBJ"/*.o | LC_ALL=C sort) "$WORK"/qt/lib/libQt6Core.a "$WORK"/qt/lib/libQt6BundledPcre2.a "$WORK"/qt/lib/libQt6BundledZLIB.a \
	--bind -o "$WORK/fet-cl.js" -s MODULARIZE=1 -s EXPORT_NAME=createFet -s ENVIRONMENT=web,worker,node \
	-s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=64MB -s MAXIMUM_MEMORY=2GB -s TOTAL_STACK=16MB -s EXIT_RUNTIME=0 \
	-s FORCE_FILESYSTEM=1 -s EXPORTED_FUNCTIONS=_fetRun,_malloc,_free -s EXPORTED_RUNTIME_METHODS=ccall,FS
cp "$WORK/fet-cl.js" "$ENGINE/built/fet-cl.js"
gzip -9 -n -c "$WORK/fet-cl.wasm" > "$ENGINE/built/fet-cl.wasm.gz"
ls -l "$ENGINE/built"
