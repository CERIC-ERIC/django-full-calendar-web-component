/**
 * Calendar Web Component
 *
 * A custom HTML element that integrates FullCalendar with Django forms.
 * Manages calendar events, proposals, instruments, and user interactions.
 */
class CalendarElement extends HTMLElement {
  /**
   * Attributes that trigger attributeChangedCallback when modified
   */
  static observedAttributes = [
    "value",
    "name",
    "options",
    "instruments",
    "proposals",
  ];

  /**
   * Color palette for different events
   */
  static EVENT_COLORS = [
    "#17a2b8",
    "#009688",
    "#ff9800",
    "#9c27b0",
    "#f44336",
    "#673ab7",
    "#e91e63",
    "#03a9f4",
    "#3f51b5",
    "#4caf50",
    "#ffc107",
    "#8bc34a",
    "#795548",
    "#607d8b",
    "#ff5722",
    "#cddc39",
  ];

  /**
   * Background color for reserved events
   */
  static RESERVED_BG = "#9e9e9e";

  /**
   * Get a color from the palette based on an index
   */
  static getEventColor = (colorIndex) => {
    return CalendarElement.EVENT_COLORS[
      colorIndex % CalendarElement.EVENT_COLORS.length
    ];
  };

  /**
   * The FullCalendar instance
   */
  _calendar = null;

  /**
   * The hidden input element, to be used in forms
   */
  _input = null;

  /**
   * Array of proposal objects, used to color events and get extra proposal data
   */
  _proposals = [];

  /**
   * Array of instrument objects, used to create resources and to get extra instrument data
   */
  _instruments = [];

  //==============================================================
  // HTML ELEMENT LIFECYCLE METHODS
  //==============================================================

  /**
   * Called when the element is added to the DOM
   * Initialize the calendar and data
   */
  connectedCallback() {
    // Populate instruments and proposals data from attributes
    this.fetchInstruments();
    this.fetchProposals();
    // Initialize the calendar with options
    this.handleOptions(this.getAttribute("options"));
    // Initialize the hidden input
    this.handleValue(this.getAttribute("value"), this.getAttribute("name"));
  }

  /**
   * Called when the element is removed from the DOM
   * Clean up resources to prevent memory leaks
   */
  disconnectedCallback() {
    // destroy the calendar
    this._calendar.destroy();
    // dispose all tooltips
    FCTooltip.disposeAll();
  }

  /**
   * Called when an observed attribute changes
   * Update component state accordingly
   */
  attributeChangedCallback(name) {
    // Update the calendar options
    if (name === "options" && this._calendar) {
      this.handleOptions(this.getAttribute("options"));
    }

    // Update the input value and name
    if (["name", "value"].includes(name)) {
      this.handleValue(this.getAttribute("value"), this.getAttribute("name"));
    }

    // refetch calendar events only if value was modified externally
    if (name === "value" && this._calendar && !this._isInternalValueChange) {
      this._calendar.refetchEvents();
    }

    // refetch proposals
    if (name === "proposals" && this._calendar) {
      this.fetchProposals();
    }

    // refetch instruments
    if (name === "instruments" && this._calendar) {
      this.fetchInstruments();
      this._calendar.refetchResources();
    }
  }

  //==============================================================
  // ATTRIBUTE HANDLING METHODS
  //==============================================================

  /**
   * Parse options and initialize/update the calendar
   */
  handleOptions(optionsStr) {
    this._options = JSON.parse(optionsStr);
    if (this._calendar) {
      this._calendar.resetOptions(this.getFullCalendarOptions());
    } else {
      const fcOptions = this.getFullCalendarOptions();
      let calendarEl = document.createElement("div");
      calendarEl.className = "calendar-wrapper fc";
      this.appendChild(calendarEl);
      let calendar = new FullCalendar.Calendar(calendarEl, fcOptions);
      this._calendar = calendar;
      calendar.render();
    }
  }

  /**
   * Create or update the hidden input that sends data to the server
   */
  handleValue(value, name) {
    if (!this._input) {
      this._input = document.createElement("input");
      this._input.type = "hidden";
      this._input.name = name;
      // This input is only intended to send the value to the server
      this._input.readOnly = true;
      this.appendChild(this._input);
    }
    this._input.name = name;
    this._input.value = value;
  }

  //==============================================================
  // DATA FETCHING AND TRANSFORMATION METHODS
  //==============================================================

  /**
   * Load proposals data from attribute
   */
  fetchProposals = () => {
    this._proposals = JSON.parse(this.getAttribute("proposals"));
  };

  /**
   * Load instruments data from attribute
   */
  fetchInstruments = () => {
    this._instruments = JSON.parse(this.getAttribute("instruments"));
  };

  /**
   * Convert an event object to FullCalendar format
   */
  eventToFCEvent = (event) => {
    const classList = ["fc-event", "fc-event-clickable"];
    const newEvent = {
      id: `${event.id}`,
      start: event.start,
      end: event.end,
      extendedProps: {
        ...(event.extendedProps || {}),
        extra_experimental_hours:
          event.extra_experimental_hours !== undefined
            ? event.extra_experimental_hours
            : event.extendedProps?.extra_experimental_hours,
        sample_preparation_hours:
          event.sample_preparation_hours !== undefined
            ? event.sample_preparation_hours
            : event.extendedProps?.sample_preparation_hours,
        data_analysis_hours:
          event.data_analysis_hours !== undefined
            ? event.data_analysis_hours
            : event.extendedProps?.data_analysis_hours,
        note:
          event.note !== undefined
            ? event.note
            : event.extendedProps?.note,
      },
    };
    if (event.executed_remotely) {
      newEvent.extendedProps = {
        ...newEvent.extendedProps,
        executedRemotely: event.executed_remotely,
      };
      classList.push("event--remote");
    }

    if (event.instrument) {
      // instrument id is used as resourceId
      newEvent.resourceId = `${event.instrument}`;
    }

    // Proposals sets the color and title
    if (event.proposal) {
      newEvent.extendedProps = {
        ...newEvent.extendedProps,
        proposal: event.proposal,
      };
      const proposal = this._proposals.find((p) => p.id === event.proposal);

      if (proposal) {
        const proposalIndex = this._proposals.indexOf(proposal);
        const proposalColor = CalendarElement.getEventColor(proposalIndex);
        newEvent.title = proposal.title;
        newEvent.color = proposalColor;
        newEvent.backgroundColor = proposalColor;
        newEvent.borderColor = proposalColor;
      }
    }

    if (event.type) {
      newEvent.extendedProps = {
        ...newEvent.extendedProps,
        type: event.type,
      };
      classList.push(`event--type-${event.type}`);

      if (event.type === "reserved") {
        newEvent.color = CalendarElement.RESERVED_BG;
        newEvent.backgroundColor = CalendarElement.RESERVED_BG;
        newEvent.borderColor = CalendarElement.RESERVED_BG;
        newEvent.title = "Reserved";
      }
    }

    // Concat event title
    if (event.title) {
      newEvent.title = newEvent.title
        ? `${newEvent.title}: ${event.title}`
        : event.title;
    }

    // Fallback title and color for events without proposal or unset values
    if (!newEvent.title) {
      newEvent.title = event.type === "experiment" ? "Experiment" : "Event";
    }
    if (!newEvent.color && !newEvent.backgroundColor) {
      newEvent.color = CalendarElement.EVENT_COLORS[0];
      newEvent.backgroundColor = CalendarElement.EVENT_COLORS[0];
      newEvent.borderColor = CalendarElement.EVENT_COLORS[0];
    } else if (!newEvent.color) {
      newEvent.color = newEvent.backgroundColor;
    }

    newEvent.className = classList.join(" ");
    newEvent.classNames = classList;

    /* if (event.executed_remotely) {
      newEvent.title = `🌐 Remote · ${newEvent.title}`;
    } */

    // Event-specific permissions may restrict global editing permissions.
    if (event.extendedProps?.canEdit === false) {
      newEvent.editable = false;
      newEvent.startEditable = false;
      newEvent.durationEditable = false;
    }

    return newEvent;
  };

  //==============================================================
  // FULLCALENDAR CONFIGURATION METHODS
  //==============================================================

  /**
   * Generate FullCalendar configuration options
   */
  getFullCalendarOptions = () => {
    const isReadOnly = this.hasAttribute("readonly");
    const {
      hasChangePermission,
      hasDeletePermission,
      themeSystem,
      resourceAreaHeaderContent,
      resourceAreaWidth,
      buttonText: deprecatedButtonText,
      ...customOptions
    } = this._options || {};

    // Default button configurations with Font Awesome icons for toolbar buttons
    const defaultButtons = {
      prev: {
        iconClass: "fas fa-chevron-left",
        display: "icon",
        class: "btn btn-outline-secondary fc-btn-nav fc-btn-prev",
      },
      next: {
        iconClass: "fas fa-chevron-right",
        display: "icon",
        class: "btn btn-outline-secondary fc-btn-nav fc-btn-next",
      },
      prevYear: {
        iconClass: "fas fa-angle-double-left",
        display: "icon",
        class: "btn btn-outline-secondary fc-btn-nav fc-btn-prev-year",
      },
      nextYear: {
        iconClass: "fas fa-angle-double-right",
        display: "icon",
        class: "btn btn-outline-secondary fc-btn-nav fc-btn-next-year",
      },
      today: {
        text: "Today",
        iconClass: "fas fa-calendar-day",
        display: "both",
        class: "btn btn-outline-secondary fc-btn-nav fc-btn-today",
      },
      dayGridMonth: {
        text: "Month",
        iconClass: "fas fa-calendar-alt",
        display: "both",
        class: "btn btn-primary fc-btn-view fc-btn-month",
      },
      dayGridDay: {
        text: "Day",
        iconClass: "fas fa-calendar-day",
        display: "both",
        class: "btn btn-primary fc-btn-view fc-btn-day",
      },
      timeGridWeek: {
        text: "Week",
        iconClass: "fas fa-calendar-week",
        display: "both",
        class: "btn btn-primary fc-btn-view fc-btn-week",
      },
      timeGridDay: {
        text: "Day",
        iconClass: "fas fa-calendar-day",
        display: "both",
        class: "btn btn-primary fc-btn-view fc-btn-day",
      },
      resourceTimeline: {
        text: "Timeline",
        iconClass: "fas fa-stream",
        display: "both",
        class: "btn btn-primary fc-btn-view fc-btn-timeline",
      },
      resourceTimelineFourDays: {
        text: "Timeline",
        iconClass: "fas fa-stream",
        display: "both",
        class: "btn btn-primary fc-btn-view fc-btn-timeline",
      },
    };

    const buttons = {
      ...defaultButtons,
      ...(this._options?.buttons || {}),
    };

    // Backward compatibility: map views[viewName].buttonText to buttons[viewName] for v7
    if (this._options?.views) {
      for (const [viewName, viewConfig] of Object.entries(this._options.views)) {
        if (viewConfig) {
          const existingBtn = buttons[viewName] || {};
          buttons[viewName] = {
            ...existingBtn,
            ...(viewConfig.buttonText ? { text: viewConfig.buttonText } : {}),
            ...(viewConfig.iconClass ? { iconClass: viewConfig.iconClass } : {}),
            display:
              viewConfig.buttonDisplay ||
              existingBtn.display ||
              (viewConfig.buttonText ? "both" : undefined),
          };
        }
      }
    }

    return {
      // === License key ===
      schedulerLicenseKey: window.__FC_LICENSE_KEY, // Don't modify this line, check the README for more information

      // === Event/Resource sources ===
      events: this.eventSource,
      resources: this.resourceSource,

      // === Event handlers ===
      eventDidMount: this.handleEventDidMount,
      eventWillUnmount: this.handleEventWillUnmount,
      eventChange: this.handleEventChange,
      eventRemove: this.handleEventRemove,
      eventContent: this.renderEventContent,

      // === Display options ===
      initialView: this._options?.initialView,
      views: this._options?.views,
      headerToolbar: this._options?.headerToolbar,
      buttons: buttons,
      slotDuration: this._options?.slotDuration,
      nowIndicator: true,
      resourceColumnHeaderContent:
        this._options?.resourceColumnHeaderContent ||
        resourceAreaHeaderContent ||
        "Instruments",
      resourceColumnsWidth:
        this._options?.resourceColumnsWidth ||
        resourceAreaWidth ||
        "200px",
      filterResourcesWithEvents: true,

      // === Custom options from attribute ===
      ...customOptions,

      // === Editing options ===
      editable: hasChangePermission && !isReadOnly,
      eventOverlap: false,
      eventResourceEditable: false,
    };
  };

  /**
   * Provide events data to FullCalendar
   */
  eventSource = (_fetchInfo, successCallback, failureCallback) => {
    try {
      const events = JSON.parse(this.getAttribute("value"));
      const fcEvents = events.map(this.eventToFCEvent);
      successCallback(fcEvents);
    } catch (error) {
      failureCallback(error);
    }
  };

  /**
   * Provide resources data to FullCalendar
   */
  resourceSource = (_fetchInfo, successCallback) => {
    try {
      // create resources from the instruments
      successCallback(this._instruments);
    } catch (error) {
      failureCallback(error);
    }
  };

  //==============================================================
  // EVENT HANDLING METHODS
  //==============================================================


    /**
   * Render event content with optional remote badge
   */
  renderEventContent = (arg) => {
    const wrapper = document.createElement("div");
    wrapper.className = "fc-event-custom-content";

    if (arg.event.extendedProps.executedRemotely) {
      const badge = document.createElement("span");
      badge.className = "fc-event-badge fc-event-badge--remote";
      badge.textContent = "Remote";
      wrapper.appendChild(badge);
    }

    const title = document.createElement("span");
    title.className = "fc-event-custom-title";
    title.textContent = arg.event.title;
    wrapper.appendChild(title);

    return { domNodes: [wrapper] };
  };
  /**
   * Called when an event is added to the DOM
   * Sets up tooltips and event listeners
   */
  handleEventDidMount = (info) => {
    // only handle tooltips for non-mirror events
    if (!info.isMirror) {
      const instrumentId = info.event.getResources()?.[0]?.id.toString();
      const instrument = instrumentId ? this._instruments.find((i) => `${i.id}` === instrumentId) : null;

      const proposal = this._proposals.find(
        (p) => p.id === info.event.extendedProps.proposal
      );

      new FCTooltip(
        info.el,
        info.event,
        {
          type: info.event.extendedProps.type,
          instrument,
          proposal,
          executedRemotely: info.event.extendedProps.executedRemotely,
        },
        {
          canEdit:
            this._options.hasChangePermission &&
            !this.hasAttribute("readonly") &&
            info.event.extendedProps.canEdit !== false,
          canDelete:
            this._options.hasDeletePermission &&
            !this.hasAttribute("readonly") &&
            info.event.extendedProps.canDelete !== false,
        },
        this
      );
    }
  };

  /**
   * Called when an event is removed from the DOM
   * Cleans up tooltips
   */
  handleEventWillUnmount = (info) => {
    // only handle tooltips for non-mirror events
    if (!info.isMirror) {
      FCTooltip.getInstance(info.event)?.dispose();
    }
  };

  /**
   * Called when an event is changed by drag/resize
   * Updates the underlying data
   */
  handleEventChange = (changeInfo) => {
    if (this._suppressEventChange) return;
    if (!changeInfo?.event?.id) return;

    // write changes into the attribute
    const events = JSON.parse(this.getAttribute("value"));
    const eventIndex = events.findIndex(
      (e) => `${e.id}` === `${changeInfo.event.id}`
    );

    if (eventIndex === -1) return;

    // update start and end as ISO strings
    const start = changeInfo.event.start instanceof Date ? changeInfo.event.start.toISOString() : (changeInfo.event.startStr || changeInfo.event.start);
    const end = changeInfo.event.end instanceof Date ? changeInfo.event.end.toISOString() : (changeInfo.event.endStr || changeInfo.event.end);
    events[eventIndex].start = start;
    events[eventIndex].end = end;

    if (changeInfo.event.extendedProps) {
      if (events[eventIndex].extendedProps) {
        events[eventIndex].extendedProps = {
          ...events[eventIndex].extendedProps,
          ...changeInfo.event.extendedProps,
        };
      }
      if (changeInfo.event.extendedProps.extra_experimental_hours !== undefined) {
        events[eventIndex].extra_experimental_hours = changeInfo.event.extendedProps.extra_experimental_hours;
      }
      if (changeInfo.event.extendedProps.sample_preparation_hours !== undefined) {
        events[eventIndex].sample_preparation_hours = changeInfo.event.extendedProps.sample_preparation_hours;
      }
      if (changeInfo.event.extendedProps.data_analysis_hours !== undefined) {
        events[eventIndex].data_analysis_hours = changeInfo.event.extendedProps.data_analysis_hours;
      }
      if (changeInfo.event.extendedProps.note !== undefined) {
        events[eventIndex].note = changeInfo.event.extendedProps.note;
      }
    }

    this._isInternalValueChange = true;
    try {
      this.setAttribute("value", JSON.stringify(events));
    } finally {
      this._isInternalValueChange = false;
    }

    // dispatch custom event and bubble it up
    this.dispatchEvent(
      new CustomEvent("change", {
        bubbles: true,
        detail: { changeInfo },
      })
    );
  };

  /**
   * Called when an event is removed from the calendar
   * Removes the event from the underlying data
   */
  handleEventRemove = (removeInfo) => {
    const events = JSON.parse(this.getAttribute("value"));
    const eventIndex = events.findIndex(
      (e) => `${e.id}` === `${removeInfo.event.id}`
    );

    events.splice(eventIndex, 1);

    this.setAttribute("value", JSON.stringify(events));

    // dispatch custom event and bubble it up
    this.dispatchEvent(
      new CustomEvent("remove", {
        bubbles: true,
        detail: { removeInfo },
      })
    );
  };

  //==============================================================
  // EVENT MANIPULATION METHODS
  //==============================================================

  /**
   * Add a new event to the calendar
   */
  addEvent = (event) => {
    const events = JSON.parse(this.getAttribute("value"));
    events.push(event);
    this.setAttribute("value", JSON.stringify(events));
  };
}

// Register the custom element
customElements.define("calendar-element", CalendarElement);
