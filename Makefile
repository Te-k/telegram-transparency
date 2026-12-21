JS_FILES := $(wildcard static/*.js)
JSON_FILES := dataset.json
PYTHON ?= python3
JSC := /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc

.PHONY: check lint syntax check-js check-json

# Full check: syntax of every JS and JSON file, then the dataset linter
check: syntax lint

syntax: check-json check-js

lint:
	$(PYTHON) scripts/linter.py

check-json:
	@for f in $(JSON_FILES); do \
		$(PYTHON) -m json.tool "$$f" > /dev/null || { echo "Invalid JSON: $$f"; exit 1; }; \
		echo "JSON OK: $$f"; \
	done

# Uses node if installed, otherwise the JavaScriptCore shell shipped with macOS
check-js:
	@for f in $(JS_FILES); do \
		if command -v node > /dev/null; then \
			node --check "$$f" || { echo "Invalid JS: $$f"; exit 1; }; \
		elif [ -x "$(JSC)" ]; then \
			"$(JSC)" -e "checkSyntax('$$f')" || { echo "Invalid JS: $$f"; exit 1; }; \
		else \
			echo "No JavaScript engine found (install node)"; exit 1; \
		fi; \
		echo "JS OK: $$f"; \
	done
