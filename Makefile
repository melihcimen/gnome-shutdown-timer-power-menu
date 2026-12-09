UUID = shutdown-timer-power-menu@melihcimen.github.io
DEST = $(HOME)/.local/share/gnome-shell/extensions/$(UUID)
FILES = extension.js stylesheet.css metadata.json

.PHONY: install uninstall zip

install:
	mkdir -p $(DEST)
	cd $(UUID) && cp $(FILES) $(DEST)/

uninstall:
	rm -rf $(DEST)

zip:
	mkdir -p dist && rm -f dist/$(UUID).shell-extension.zip
	cd $(UUID) && zip -q ../dist/$(UUID).shell-extension.zip $(FILES)
