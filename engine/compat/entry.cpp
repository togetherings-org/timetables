// Starts fet-cl from JavaScript. args: the command-line options, one per line.
// FET keeps its data in globals: use a new instance of the module for each run.
#include <string>
#include <vector>
#include <emscripten.h>
int fetMain(int argc, char **argv);
extern "C" EMSCRIPTEN_KEEPALIVE int fetRun(const char *args) {
	static std::vector<std::string> words{"fet-cl"};
	static std::vector<char *> argv;
	std::string all(args);
	size_t start = 0;
	while (start < all.size()) {
		size_t end = all.find('\n', start);
		if (end == std::string::npos) end = all.size();
		words.push_back(all.substr(start, end - start));
		start = end + 1;
	}
	for (auto &w : words) argv.push_back(&w[0]);
	argv.push_back(nullptr);
	return fetMain((int)words.size(), argv.data());
}
