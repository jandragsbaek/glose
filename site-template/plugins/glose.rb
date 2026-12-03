# frozen_string_literal: true

require "cgi"

module Glose
  FILE_NAME = %r!\A(\d{4})-(\d{1,2})-(\d{1,2})-(.+)\z!

  def self.file_parts(resource)
    resource.relative_path.basename(".*").to_s.match(FILE_NAME)
  end

  MONTHS = %w[januar februar marts april maj juni juli august september oktober
              november december].freeze

  # "6. december 2026"
  def self.danish_date(date)
    date = date.to_date if date.respond_to?(:to_date)
    "#{date.day}. #{MONTHS[date.month - 1]} #{date.year}"
  end
end

# Date and slug from the file name, as Glose wrote it. A Hash with raw_value
# skips Bridgetown's slugify, so the slug lands in the URL verbatim.
Bridgetown::Resource::PermalinkProcessor.register_placeholder :glose_date, ->(resource) do
  if (m = Glose.file_parts(resource))
    { raw_value: format("%04d/%02d/%02d", m[1].to_i, m[2].to_i, m[3].to_i) }
  else
    { raw_value: resource.date.strftime("%Y/%m/%d") }
  end
end

Bridgetown::Resource::PermalinkProcessor.register_placeholder :glose_slug, ->(resource) do
  m = Glose.file_parts(resource)
  { raw_value: m ? m[4] : resource.basename_without_ext }
end

class Bridgetown::TemplateView::Helpers
  def danish_date(date) = Glose.danish_date(date)

  def site_name = site.config["glose_site_name"]

  def design = site.config["glose_design"]

  # The footnote list kramdown puts at the end of a post, split off so a
  # design can set it beside the text. Returns [body, footnotes].
  def split_footnotes(html)
    html = html.to_s
    marker = '<div class="footnotes" role="doc-endnotes">'
    at = html.rindex(marker)
    return [safe(html), nil] unless at

    [safe(html[0...at]), safe(html[at..])]
  end

  def book_of(resource)
    book = resource.data["book"]
    book.is_a?(Hash) && book.values.any? { _1.to_s.strip != "" } ? book : nil
  end

  def rating_of(resource)
    rating = resource.data["rating"].to_i
    rating.between?(1, 5) ? rating : nil
  end

  def verdict_of(resource)
    verdict = resource.data["verdict"].to_s.strip
    verdict.empty? ? nil : verdict
  end

  def cover_of(resource)
    cover = resource.data["cover"].to_s.strip
    return if cover.empty?

    cover.match?(%r!\A(https?:)?//!) ? cover : relative_url(cover)
  end

  def posts_newest_first
    site.collections.posts.resources.sort_by { [_1.date, _1.relative_path.to_s] }.reverse
  end
end

class Bridgetown::TemplateView::Helpers
  FONTS = {
    "anbefaling" => "family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,500;0,7..72,600;1,7..72,400&family=Caveat:wght@500;600",
    "klaedebind" => "family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Libre+Caslon+Display",
    "koptisk" => "family=Petrona:ital,wght@0,400;0,500;0,600;1,400&family=Alegreya+Sans+SC:wght@500",
  }.freeze

  def font_stylesheet = "https://fonts.googleapis.com/css2?#{FONTS.fetch(design)}&display=swap"

  def esc(text) = CGI.escapeHTML(text.to_s)

  # "Tove Ditlevsen · <i>Barndom</i> · Gyldendal 1967", leaving out what is missing.
  def book_line(book)
    return "" unless book

    issued = [book["publisher"], book["year"]].map { _1.to_s.strip }.reject(&:empty?).join(" ")
    parts = [
      (esc(book["author"]) unless book["author"].to_s.strip.empty?),
      ("<i>#{esc(book["title"])}</i>" unless book["title"].to_s.strip.empty?),
      (esc(issued) unless issued.empty?),
    ].compact
    safe(parts.join(" · "))
  end

  # "om <i>Barndom</i> af Tove Ditlevsen"
  def book_about(book)
    return "" unless book && !book["title"].to_s.strip.empty?

    by = book["author"].to_s.strip
    safe("om <i>#{esc(book["title"])}</i>#{" af #{esc(by)}" unless by.empty?}")
  end

  def reading_time(html)
    words = html.to_s.gsub(%r!<[^>]+>!, " ").split.size
    minutes = [(words / 200.0).ceil, 1].max
    minutes == 1 ? "1 minut" : "#{minutes} minutter"
  end

  def iso_date(date) = date.to_date.iso8601
end

class Bridgetown::TemplateView::Helpers
  # The post's text as HTML, for the feed (escaped once by ERB).
  def feed_content(post)
    String.new(markdownify(post.untransformed_content.to_s).to_s)
  end
end
