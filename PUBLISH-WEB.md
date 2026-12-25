# Publishing Milas City to its own web address

The game is also served at https://mekug1.github.io/milas-city/ (GitHub Pages, repository Mekug1/milas-city, branch gh-pages; main is kept identical).
After every publish to the Claude page, also push this folder there:

    git clone --depth 1 https://github.com/Mekug1/milas-city /home/user/milas-city   # once; add the repo to the session first
    cd /home/user/milas-city && git pull -q && cp -r /mnt/project-files/milas-city/. . && git add -A && git commit -qm "Update game" && git push origin HEAD:main && git push origin HEAD:gh-pages
