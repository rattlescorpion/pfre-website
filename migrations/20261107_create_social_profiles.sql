-- PFRE CRM: Social and digital profile links for contacts and organisations.
-- Preview-only additive migration. Supports multiple profiles per owner.
-- Historical platforms remain selectable but are marked as legacy/defunct where applicable.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.contacts') IS NULL THEN
    RAISE EXCEPTION 'Required table public.contacts does not exist.';
  END IF;
  IF to_regclass('public.pfre_organizations') IS NULL THEN
    RAISE EXCEPTION 'Required table public.pfre_organizations does not exist. Apply the contact/business compliance migration first.';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.pfre_social_platforms (
  platform_code VARCHAR(60) PRIMARY KEY,
  platform_name VARCHAR(120) NOT NULL,
  platform_category VARCHAR(40) NOT NULL DEFAULT 'social_network',
  base_url VARCHAR(500),
  platform_status VARCHAR(16) NOT NULL DEFAULT 'active'
    CHECK (platform_status IN ('active', 'legacy', 'defunct', 'regional', 'other')),
  supports_personal BOOLEAN NOT NULL DEFAULT TRUE,
  supports_business BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.pfre_social_platforms
  (platform_code, platform_name, platform_category, base_url, platform_status, notes)
VALUES
  ('instagram','Instagram','photo_video','https://www.instagram.com/','active',NULL),
  ('tiktok','TikTok','short_video','https://www.tiktok.com/','active',NULL),
  ('snapchat','Snapchat','messaging_media','https://www.snapchat.com/','active',NULL),
  ('telegram','Telegram','messaging','https://t.me/','active',NULL),
  ('whatsapp','WhatsApp','messaging','https://www.whatsapp.com/','active','Record personal or business account type separately.'),
  ('whatsapp_business','WhatsApp Business','business_messaging','https://www.whatsapp.com/business/','active',NULL),
  ('facebook','Facebook','social_network','https://www.facebook.com/','active',NULL),
  ('facebook_messenger','Facebook Messenger','messaging','https://www.messenger.com/','active',NULL),
  ('threads','Threads','microblogging','https://www.threads.net/','active',NULL),
  ('x_twitter','X (Twitter)','microblogging','https://x.com/','active',NULL),
  ('reddit','Reddit','community_forum','https://www.reddit.com/','active',NULL),
  ('youtube','YouTube','video_sharing','https://www.youtube.com/','active',NULL),
  ('linkedin','LinkedIn','professional_network','https://www.linkedin.com/','active',NULL),
  ('bluesky','Bluesky','microblogging','https://bsky.app/','active',NULL),
  ('mastodon','Mastodon','federated_network',NULL,'active','Store the full instance/profile URL; instances are distributed.'),
  ('twitch','Twitch','live_streaming','https://www.twitch.tv/','active',NULL),
  ('pinterest','Pinterest','visual_discovery','https://www.pinterest.com/','active',NULL),
  ('discord','Discord','community_messaging','https://discord.com/','active',NULL),
  ('wechat','WeChat','messaging','https://www.wechat.com/','active',NULL),
  ('qq','QQ','messaging','https://im.qq.com/','active',NULL),
  ('quora','Quora','q_and_a','https://www.quora.com/','active',NULL),
  ('tumblr','Tumblr','blogging','https://www.tumblr.com/','active',NULL),
  ('flickr','Flickr','photo_sharing','https://www.flickr.com/','active',NULL),
  ('vimeo','Vimeo','video_sharing','https://vimeo.com/','active',NULL),
  ('soundcloud','SoundCloud','audio_sharing','https://soundcloud.com/','active',NULL),
  ('medium','Medium','blogging','https://medium.com/','active',NULL),
  ('substack','Substack','publishing','https://substack.com/','active',NULL),
  ('wordpress','WordPress','blogging','https://wordpress.com/','active',NULL),
  ('blogger','Blogger','blogging','https://www.blogger.com/','active',NULL),
  ('github','GitHub','developer_network','https://github.com/','active',NULL),
  ('gitlab','GitLab','developer_network','https://gitlab.com/','active',NULL),
  ('behance','Behance','creative_portfolio','https://www.behance.net/','active',NULL),
  ('dribbble','Dribbble','creative_portfolio','https://dribbble.com/','active',NULL),
  ('researchgate','ResearchGate','academic_network','https://www.researchgate.net/','active',NULL),
  ('academia_edu','Academia.edu','academic_network','https://www.academia.edu/','active',NULL),
  ('goodreads','Goodreads','interest_network','https://www.goodreads.com/','active',NULL),
  ('letterboxd','Letterboxd','interest_network','https://letterboxd.com/','active',NULL),
  ('meetup','Meetup','events_network','https://www.meetup.com/','active',NULL),
  ('nextdoor','Nextdoor','local_network','https://nextdoor.com/','active',NULL),
  ('sharechat','ShareChat','regional_social','https://sharechat.com/','active',NULL),
  ('moj','Moj','short_video','https://mojapp.in/','active',NULL),
  ('josh','Josh','short_video','https://myjosh.in/','active',NULL),
  ('koo','Koo','microblogging',NULL,'defunct','Retained for historical records; service discontinued.'),
  ('lemon8','Lemon8','photo_lifestyle','https://www.lemon8-app.com/','active',NULL),
  ('bereal','BeReal','photo_social','https://bereal.com/','active',NULL),
  ('weibo','Sina Weibo','microblogging','https://weibo.com/','active',NULL),
  ('qzone','Qzone','social_network','https://qzone.qq.com/','active',NULL),
  ('vk','VK','social_network','https://vk.com/','active',NULL),
  ('line','LINE','messaging','https://line.me/','active',NULL),
  ('kakao_talk','KakaoTalk','messaging','https://www.kakaocorp.com/page/service/service/KakaoTalk','active',NULL),
  ('viber','Viber','messaging','https://www.viber.com/','active',NULL),
  ('skype','Skype','messaging_video',NULL,'legacy','Legacy profile records; service availability may change.'),
  ('hangouts','Google Hangouts','messaging',NULL,'defunct','Historical records only; succeeded by other Google messaging products.'),
  ('google_plus','Google+','social_network',NULL,'defunct','Historical records only; service discontinued.'),
  ('windows_live','Windows Live','messaging',NULL,'defunct','Historical records only.'),
  ('yahoo_messenger','Yahoo Messenger','messaging',NULL,'defunct','Historical records only.'),
  ('aim','AIM','messaging',NULL,'defunct','Historical records only.'),
  ('icq','ICQ','messaging',NULL,'defunct','Historical records only.'),
  ('jabber','Jabber / XMPP','messaging',NULL,'active','Use the account identifier or public profile URL where available.'),
  ('foursquare','Foursquare','location_network','https://foursquare.com/','active',NULL),
  ('yelp','Yelp','reviews_local','https://www.yelp.com/','active',NULL),
  ('tripadvisor','Tripadvisor','reviews_travel','https://www.tripadvisor.com/','active',NULL),
  ('xing','XING','professional_network','https://www.xing.com/','active',NULL),
  ('viadeo','Viadeo','professional_network',NULL,'legacy','Retained for historical records.'),
  ('threads_other','Other / custom platform','other',NULL,'other','Use for any platform not yet in the catalogue.')
ON CONFLICT (platform_code) DO UPDATE SET
  platform_name = EXCLUDED.platform_name,
  platform_category = EXCLUDED.platform_category,
  base_url = EXCLUDED.base_url,
  platform_status = EXCLUDED.platform_status,
  notes = EXCLUDED.notes,
  updated_at = CURRENT_TIMESTAMP;

CREATE TABLE IF NOT EXISTS public.pfre_social_profiles (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id VARCHAR(64),
  organization_id BIGINT,
  platform_code VARCHAR(60) NOT NULL,
  account_type VARCHAR(20) NOT NULL DEFAULT 'personal'
    CHECK (account_type IN ('personal', 'business', 'creator', 'professional', 'support', 'community', 'other')),
  profile_label VARCHAR(160),
  username_or_handle VARCHAR(255),
  profile_url TEXT NOT NULL,
  display_name VARCHAR(255),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  profile_status VARCHAR(16) NOT NULL DEFAULT 'active'
    CHECK (profile_status IN ('active', 'inactive', 'private', 'unverified', 'legacy', 'defunct')),
  verification_status VARCHAR(16) NOT NULL DEFAULT 'not_verified'
    CHECK (verification_status IN ('not_verified', 'self_confirmed', 'verified', 'failed')),
  visibility_scope VARCHAR(16) NOT NULL DEFAULT 'internal'
    CHECK (visibility_scope IN ('private', 'internal', 'shared')),
  last_verified_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_social_profiles_contact_fk FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE,
  CONSTRAINT pfre_social_profiles_org_fk FOREIGN KEY (organization_id) REFERENCES public.pfre_organizations(id) ON DELETE CASCADE,
  CONSTRAINT pfre_social_profiles_platform_fk FOREIGN KEY (platform_code) REFERENCES public.pfre_social_platforms(platform_code),
  CONSTRAINT pfre_social_profiles_owner_check CHECK (
    (contact_id IS NOT NULL AND organization_id IS NULL) OR
    (contact_id IS NULL AND organization_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS pfre_social_profiles_contact_idx
  ON public.pfre_social_profiles (contact_id, platform_code, profile_status);
CREATE INDEX IF NOT EXISTS pfre_social_profiles_org_idx
  ON public.pfre_social_profiles (organization_id, platform_code, profile_status);
CREATE INDEX IF NOT EXISTS pfre_social_profiles_handle_idx
  ON public.pfre_social_profiles (LOWER(username_or_handle));

COMMIT;
