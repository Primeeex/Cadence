-- CreateEnum
CREATE TYPE "LoopModeDb" AS ENUM ('OFF', 'TRACK', 'QUEUE', 'COUNT');

-- CreateEnum
CREATE TYPE "PlayerThemeDb" AS ENUM ('MIDNIGHT', 'VIOLET', 'EMERALD', 'SUNSET');

-- CreateEnum
CREATE TYPE "AudioSourceDb" AS ENUM ('YOUTUBE', 'YOUTUBE_MUSIC', 'SPOTIFY', 'SOUNDCLOUD', 'DIRECT', 'RADIO');

-- CreateTable
CREATE TABLE "GuildSettings" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "djRoleId" TEXT,
    "defaultVolume" INTEGER NOT NULL DEFAULT 75,
    "maxQueueSize" INTEGER NOT NULL DEFAULT 500,
    "defaultRepeatMode" "LoopModeDb" NOT NULL DEFAULT 'OFF',
    "defaultAutoplay" BOOLEAN NOT NULL DEFAULT false,
    "mode247" BOOLEAN NOT NULL DEFAULT false,
    "mode247ChannelId" TEXT,
    "mode247TextChannelId" TEXT,
    "announcementChannelId" TEXT,
    "deleteOldPlayer" BOOLEAN NOT NULL DEFAULT true,
    "restrictedChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "language" TEXT NOT NULL DEFAULT 'en',
    "playerTheme" "PlayerThemeDb" NOT NULL DEFAULT 'MIDNIGHT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedQueue" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "description" TEXT,
    "tracksJson" JSONB NOT NULL,
    "trackCount" INTEGER NOT NULL,
    "totalDurationMs" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedQueue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedPlaylist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "guildId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedPlaylist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlaylistTrack" (
    "id" TEXT NOT NULL,
    "playlistId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "source" "AudioSourceDb" NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "artworkUrl" TEXT,
    "isLive" BOOLEAN NOT NULL DEFAULT false,
    "isrc" TEXT,
    "addedById" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaylistTrack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FavoriteTrack" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "source" "AudioSourceDb" NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "artworkUrl" TEXT,
    "isLive" BOOLEAN NOT NULL DEFAULT false,
    "isrc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FavoriteTrack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayHistory" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "source" "AudioSourceDb" NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "artworkUrl" TEXT,
    "isLive" BOOLEAN NOT NULL DEFAULT false,
    "playedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "preferredSource" "AudioSourceDb" NOT NULL DEFAULT 'YOUTUBE',
    "compactPlayer" BOOLEAN NOT NULL DEFAULT false,
    "language" TEXT NOT NULL DEFAULT 'en',
    "showLyricsSynced" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuildSettings_guildId_key" ON "GuildSettings"("guildId");
CREATE INDEX "GuildSettings_guildId_idx" ON "GuildSettings"("guildId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedQueue_guildId_name_key" ON "SavedQueue"("guildId", "name");
CREATE INDEX "SavedQueue_guildId_updatedAt_idx" ON "SavedQueue"("guildId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SavedPlaylist_userId_name_key" ON "SavedPlaylist"("userId", "name");
CREATE INDEX "SavedPlaylist_userId_updatedAt_idx" ON "SavedPlaylist"("userId", "updatedAt");
CREATE INDEX "SavedPlaylist_guildId_isPublic_idx" ON "SavedPlaylist"("guildId", "isPublic");

-- CreateIndex
CREATE INDEX "PlaylistTrack_playlistId_position_idx" ON "PlaylistTrack"("playlistId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "FavoriteTrack_userId_url_key" ON "FavoriteTrack"("userId", "url");
CREATE INDEX "FavoriteTrack_userId_createdAt_idx" ON "FavoriteTrack"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PlayHistory_guildId_playedAt_idx" ON "PlayHistory"("guildId", "playedAt");
CREATE INDEX "PlayHistory_userId_playedAt_idx" ON "PlayHistory"("userId", "playedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserPreference_userId_key" ON "UserPreference"("userId");
CREATE INDEX "UserPreference_userId_idx" ON "UserPreference"("userId");

-- AddForeignKey
ALTER TABLE "SavedQueue" ADD CONSTRAINT "SavedQueue_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "GuildSettings"("guildId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaylistTrack" ADD CONSTRAINT "PlaylistTrack_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "SavedPlaylist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayHistory" ADD CONSTRAINT "PlayHistory_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "GuildSettings"("guildId") ON DELETE CASCADE ON UPDATE CASCADE;
