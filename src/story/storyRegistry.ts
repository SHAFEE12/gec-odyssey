import { CHAPTER_ONE } from './chapterOneData';
import { StoryChapterDef } from './storyTypes';

export const STORY_CHAPTERS: readonly StoryChapterDef[] = [CHAPTER_ONE];

export function getStoryChapter(chapterId: string | null | undefined): StoryChapterDef | undefined {
  if (!chapterId) return undefined;
  return STORY_CHAPTERS.find((c) => c.id === chapterId);
}
