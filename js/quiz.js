/**
 * DE VIRTUAL LAB — QUIZ ENGINE (quiz.js)
 * Interactive Self-Assessment Quiz System backed by /api/quiz/questions
 */

import { StorageEngine } from './storage.js';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export const QuizEngine = {
  questions: [],
  canManage: false,

  canManageRole(user) {
    const role = String(user?.role || '').trim().toLowerCase();
    return role === 'hod' || role === 'instructor';
  },

  async loadQuestions(topic = 'all') {
    const query = topic && topic !== 'all' ? `?topic=${encodeURIComponent(topic)}` : '';
    const res = await fetch(`/api/quiz/questions${query}`, {
      method: 'GET',
      headers: StorageEngine.getAuthHeaders(),
      credentials: 'include'
    });
    const data = await res.json();
    if (!res.ok || data.status !== 'ok') {
      throw new Error(data.message || 'Failed to load quiz questions');
    }

    this.questions = Array.isArray(data.questions) ? data.questions : [];
    const localUser = StorageEngine.getUser();
    this.canManage = Boolean(data.can_manage) || this.canManageRole(localUser);
    return { questions: this.questions, canManage: this.canManage };
  },

  async addQuestion({ question, option_a, option_b, option_c, option_d, correct_option, topic = 'general', explanation = '' }) {
    const res = await fetch('/api/quiz/questions', {
      method: 'POST',
      headers: StorageEngine.getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({
        question,
        option_a,
        option_b,
        option_c,
        option_d,
        correct_option,
        topic,
        explanation
      })
    });
    const data = await res.json();
    if (!res.ok || data.status !== 'ok') {
      throw new Error(data.message || 'Failed to add quiz question');
    }
    return data.question;
  },

  async removeQuestion(questionId) {
    const res = await fetch(`/api/quiz/questions/${encodeURIComponent(questionId)}`, {
      method: 'DELETE',
      headers: StorageEngine.getAuthHeaders(),
      credentials: 'include'
    });
    const data = await res.json();
    if (!res.ok || data.status !== 'ok') {
      throw new Error(data.message || 'Failed to remove quiz question');
    }
    this.questions = this.questions.filter(q => q.id !== Number(questionId));
    return data;
  },

  /**
   * Evaluate submitted quiz answers
   */
  submitQuiz(userAnswers) {
    let score = 0;
    const total = this.questions.length;
    const details = [];

    this.questions.forEach((q) => {
      const selected = userAnswers[q.id];
      const correctIdx = typeof q.answer === 'number'
        ? q.answer
        : OPTION_LETTERS.indexOf(String(q.correct_option || 'A').toUpperCase());
      const isCorrect = selected === correctIdx;
      if (isCorrect) score += 1;

      details.push({
        questionId: q.id,
        userAnswer: selected,
        correctAnswer: correctIdx,
        correctOption: OPTION_LETTERS[correctIdx] || 'A',
        isCorrect,
        explanation: q.explanation || ''
      });
    });

    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
    const result = { score, total, percentage, details };

    if (total > 0) {
      StorageEngine.saveQuizScore({ score: percentage, totalQuestions: total });
    }

    return result;
  }
};
