-- Company structure only. No sample products, videos or figures are ever seeded.
insert into public.company_settings (id) values (1);
insert into public.ai_employees (id, name, job_title, responsibilities, sort_order) values
  ('operations', 'Hakim', 'Operations Manager', 'Assigns work, runs the weekly cycle, chairs meetings and reports to the CEO.', 1),
  ('researcher', 'Aina', 'Product Researcher', 'Finds TikTok Shop Malaysia products and records what each source says about them.', 2),
  ('analyst', 'Mei Ling', 'Market Analyst', 'Scores opportunities and separates verified data from estimates.', 3),
  ('creative', 'Danial', 'Creative Director', 'Develops concepts and angles, and reviews creative quality.', 4),
  ('copywriter', 'Sofea', 'Copywriter', 'Writes hooks, scripts, captions and calls to action in natural Bahasa Melayu.', 5),
  ('producer', 'Kavin', 'Video Producer', 'Turns scripts into finished MP4 videos: voice, visuals, subtitles, music, render.', 6),
  ('performance', 'Arjun', 'Performance Analyst', 'Learns from the results you enter and recommends improvements.', 7),
  ('content', 'Farah', 'Content Manager', 'Runs the Video Bank and calendar, and blocks duplicates and incomplete videos.', 8);
