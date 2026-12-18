/**
 * charts.js
 * Manages Chart.js instances for Dashboard and Analytics sections.
 * Safely destroys/recreates or updates charts when data or theme changes.
 */

const Charts = (() => {
  let dashboardSubjectChart = null;
  let analyticsDailyChart = null;
  let analyticsConfidenceChart = null;

  const PALETTE = [
    "#4f46e5",
    "#0ea5e9",
    "#10b981",
    "#f59e0b",
    "#ec4899",
    "#8b5cf6",
    "#14b8a6"
  ];

  function getThemeColors() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    return {
      text: isDark ? "#cbd5e1" : "#475569",
      grid: isDark ? "rgba(148, 163, 184, 0.12)" : "rgba(15, 23, 42, 0.07)",
      surface: isDark ? "#111827" : "#ffffff"
    };
  }

  function destroyChart(instance) {
    if (instance) {
      instance.destroy();
    }
    return null;
  }

  function renderDashboardSubjectChart(subjectBreakdown) {
    const canvas = document.getElementById("dashboard-subject-chart");
    if (!canvas || typeof Chart === "undefined") return;

    dashboardSubjectChart = destroyChart(dashboardSubjectChart);
    if (!subjectBreakdown.length) return;

    const colors = getThemeColors();
    const labels = subjectBreakdown.map((s) => s.subject);
    const hoursData = subjectBreakdown.map((s) => Number((s.totalMinutes / 60).toFixed(2)));

    dashboardSubjectChart = new Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Hours Studied (Last 7 Days)",
            data: hoursData,
            backgroundColor: labels.map((_, i) => PALETTE[i % PALETTE.length]),
            borderRadius: 6,
            maxBarThickness: 44
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.parsed.y} hrs`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: colors.text }
          },
          y: {
            beginAtZero: true,
            grid: { color: colors.grid },
            ticks: {
              color: colors.text,
              callback: (val) => `${val}h`
            }
          }
        }
      }
    });
  }

  function renderAnalyticsCharts(dailyTrend, allSubjectBreakdown) {
    if (typeof Chart === "undefined") return;
    const colors = getThemeColors();

    // 1. Daily 7-Day Trend
    const dailyCanvas = document.getElementById("analytics-daily-chart");
    if (dailyCanvas) {
      analyticsDailyChart = destroyChart(analyticsDailyChart);
      analyticsDailyChart = new Chart(dailyCanvas, {
        type: "bar",
        data: {
          labels: dailyTrend.map((d) => d.label),
          datasets: [
            {
              label: "Minutes Studied",
              data: dailyTrend.map((d) => d.minutes),
              backgroundColor: "#4f46e5",
              borderRadius: 6,
              maxBarThickness: 36
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.parsed.y} min`
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: colors.text }
            },
            y: {
              beginAtZero: true,
              grid: { color: colors.grid },
              ticks: { color: colors.text }
            }
          }
        }
      });
    }

    // 2. Subject Confidence
    const confCanvas = document.getElementById("analytics-confidence-chart");
    if (confCanvas) {
      analyticsConfidenceChart = destroyChart(analyticsConfidenceChart);
      analyticsConfidenceChart = new Chart(confCanvas, {
        type: "bar",
        data: {
          labels: allSubjectBreakdown.map((s) => s.subject),
          datasets: [
            {
              label: "Avg Confidence (1-5)",
              data: allSubjectBreakdown.map((s) => s.avgConfidence),
              backgroundColor: allSubjectBreakdown.map((s) =>
                s.avgConfidence < 3 ? "#ef4444" : s.avgConfidence < 4 ? "#f59e0b" : "#10b981"
              ),
              borderRadius: 6,
              maxBarThickness: 36
            }
          ]
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false }
          },
          scales: {
            x: {
              min: 0,
              max: 5,
              grid: { color: colors.grid },
              ticks: { color: colors.text, stepSize: 1 }
            },
            y: {
              grid: { display: false },
              ticks: { color: colors.text }
            }
          }
        }
      });
    }
  }

  return {
    renderDashboardSubjectChart,
    renderAnalyticsCharts
  };
})();
