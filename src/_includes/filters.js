const markdownIt = require('markdown-it');
const md = markdownIt({ html: true, breaks: true, linkify: true });

module.exports = function(eleventyConfig) {
  eleventyConfig.addNunjucksFilter("getCategory", function(source, sourceCategories, fallback = 'Uncategorized') {
    if (!source || !sourceCategories) return '';
    return sourceCategories[source] || fallback;
  });

  eleventyConfig.addNunjucksFilter("slugify", function(str) {
    if (!str) return '';
    return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  });

  // Strip subtitle noise from pen titles — everything from the colon onward
  eleventyConfig.addFilter("penShortTitle", function(title) {
    if (!title) return '';
    const colonIdx = title.indexOf(':');
    return colonIdx > -1 ? title.slice(0, colonIdx).trim() : title;
  });

  // Render inline markdown content (used for translated pen bodies)
  eleventyConfig.addFilter("md", function(content) {
    if (!content) return '';
    return md.render(content);
  });
};
