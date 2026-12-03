# frozen_string_literal: true

# Glose owns glose-site.json. This file reads it on every build, so a new name
# or design needs no change here. The address comes from the Pages workflow
# (actions/configure-pages), so a project site and a custom domain both work.

require "json"
require "uri"

Bridgetown.configure do |config|
  glose = JSON.parse(File.read(File.join(root_dir, "glose-site.json")))

  designs = %w[anbefaling klaedebind koptisk]
  design = glose["design"].to_s
  design = "anbefaling" unless designs.include?(design)

  # GLOSE_BASE_URL / GLOSE_BASE_PATH come from actions/configure-pages
  # (base_url "https://owner.github.io/repo", base_path "/repo"; both without
  # a path for a custom domain). Without them, `url` in glose-site.json is used.
  base_url = ENV["GLOSE_BASE_URL"].to_s.strip
  base_url = glose["url"].to_s.strip if base_url.empty?
  base_path = ENV.key?("GLOSE_BASE_PATH") ? ENV["GLOSE_BASE_PATH"].to_s.strip : nil

  uri = URI.parse(base_url) rescue nil
  if uri&.host
    base_path ||= uri.path.to_s
    origin = "#{uri.scheme}://#{uri.host}#{":#{uri.port}" unless uri.port == uri.default_port}"
  else
    origin = ""
    base_path ||= ""
  end
  base_path = "/#{base_path.to_s.delete_prefix("/").delete_suffix("/")}"

  url origin
  base_path base_path

  template_engine "erb"
  timezone "Europe/Copenhagen"

  # Glose sends a post when it is meant to be online. A date "in the future"
  # (another time zone, or a date she chose) must not hide it.
  future true

  # The post URL is the one Glose names in postUrl: /{year}/{month}/{day}/{slug}/
  # with the date and slug taken from the file name, never from the title.
  collections do
    posts do
      permalink "/:glose_date/:glose_slug/"
    end
  end

  kramdown do
    footnote_backlink "&#8617;&#xFE0E;"
    footnote_backlink_inline false
  end

  glose_site_name glose["name"].to_s.strip.then { _1.empty? ? "Min hjemmeside" : _1 }
  glose_design design
end
